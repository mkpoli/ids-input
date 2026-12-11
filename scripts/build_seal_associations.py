#!/usr/bin/env python3
"""Build data/seal-component-associations.json.gz: Small Seal ↔ Han component associations.

Primary key is always the Small Seal component identity (`u:3Dxxx` for encoded Unicode Small Seal
characters, `seal:<template_id>` for Sealie's reviewed positional templates), never a Han
character. Many-to-many Han ↔ Seal links carry explicit provenance (`basis` and `tier`):

  - source:    Unicode 18.0 SealSources.txt (`kSEAL_MCJK`, `kSEAL_Rad`)
  - editorial: Sealie shared templates (`han-decompose` export `components.tsv`),
               grapheme-family bridges (`grapheme-families.tsv`, e.g. 𠙵→口, 𨸏→阜),
               and Han component positional/radical forms (`data/component-forms.tsv`)
  - derived:   occurrence-aggregated cuts from `han-decompose` (`sealie_parts.sqlite`)

Run:
  python3 scripts/build_seal_associations.py
"""
from __future__ import annotations

import argparse
import collections
import gzip
import hashlib
import json
import re
import sqlite3
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
FORMAT_VERSION = 1
TIER_RANK = {"source": 0, "editorial": 1, "derived": 2}
SEAL_RE = re.compile(r"^u:(3[DEF][0-9A-F]{3})$")
TEMPLATE_RAD_RE = re.compile(r"^seal:\d+-(3[DEF][0-9A-F]{3})-([a-z]+)-")
SLOT_SHORT = {"left": "L", "right": "R", "top": "T", "bottom": "B"}


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def is_seal_cp(cp: int) -> bool:
    return 0x3D000 <= cp <= 0x3FC3F


def seal_ref(char: str) -> str:
    return f"u:{ord(char):X}"


def han_char_from_ref(ref: str) -> str | None:
    if ref.startswith("u:"):
        try:
            cp = int(ref[2:], 16)
        except ValueError:
            return None
        if not is_seal_cp(cp):
            return chr(cp)
    return None


def read_seal_sources(path: Path) -> tuple[dict[str, list[str]], dict[str, list[str]], set[str]]:
    """Return (seal_ref -> [mcjk_chars], seal_ref -> [rad_ids], radical_head_refs)."""
    raw = gzip.decompress(path.read_bytes()) if path.suffix == ".gz" else path.read_bytes()
    mcjk: dict[str, list[str]] = collections.defaultdict(list)
    rads: dict[str, list[str]] = collections.defaultdict(list)
    heads: set[str] = set()
    for line in raw.decode("utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) != 3:
            continue
        cp_str, key, value = parts
        if not cp_str.startswith("U+"):
            continue
        cp = int(cp_str[2:], 16)
        if not is_seal_cp(cp):
            continue
        ref = f"u:{cp:X}"
        if key == "kSEAL_MCJK":
            for token in value.split():
                ch = chr(int(token, 16))
                if ch not in mcjk[ref]:
                    mcjk[ref].append(ch)
        elif key == "kSEAL_Rad":
            for token in value.split():
                rads[ref].append(token)
                if "." in token and int(token.split(".")[1], 16) == cp:
                    heads.add(ref)
    return dict(mcjk), dict(rads), heads


def read_component_forms(path: Path) -> dict[str, list[str]]:
    """Return canonical_char -> [positional/radical form chars] from data/component-forms.tsv."""
    forms: dict[str, list[str]] = collections.defaultdict(list)
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#") or line.startswith("form\t"):
            continue
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        form, char = parts[0], parts[1]
        if len(form) == 1 and len(char) == 1 and form != char:
            if form not in forms[char]:
                forms[char].append(form)
    return dict(forms)


def read_grapheme_bridges(path: Path) -> dict[str, list[tuple[str, str]]]:
    """Return seal_ref -> [(bridged_han_char, via_mcjk_char)] from grapheme-families.tsv.

    Bridges kSEAL_MCJK head forms (e.g. 𠙵, 𨸏) to the family's canonical head and merged
    modern members (e.g. 口, 阜) without overriding direct kSEAL_MCJK mappings.
    """
    head_members: dict[str, set[str]] = collections.defaultdict(set)
    seal_rows: list[tuple[str, str, str]] = []  # (head_id, mcjk_char, seal_ref)
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#") or line.startswith("head\t"):
            continue
        parts = line.split("\t")
        if len(parts) < 6:
            continue
        head, a, b, _rel, _src, role = parts[:6]
        if head.startswith("U+"):
            head_members[head].add(chr(int(head[2:], 16)))
        if role == "seal" and len(b) == 1 and is_seal_cp(ord(b)):
            seal_rows.append((head, a, seal_ref(b)))
        elif role in ("merge", "corroborates"):
            if len(a) == 1 and not is_seal_cp(ord(a)):
                head_members[head].add(a)
            if len(b) == 1 and not is_seal_cp(ord(b)):
                head_members[head].add(b)

    bridges: dict[str, list[tuple[str, str]]] = collections.defaultdict(list)
    for head, via, sref in seal_rows:
        seen: set[str] = {via}
        # Prefer the family's canonical head first, then other merged members in code-point order.
        head_ch = chr(int(head[2:], 16)) if head.startswith("U+") else ""
        ordered = ([head_ch] if head_ch else []) + sorted(head_members[head] - {head_ch})
        for member in ordered:
            if member and member not in seen:
                seen.add(member)
                bridges[sref].append((member, via))
    return dict(bridges)


def read_han_decompose_templates(path: Path) -> dict[str, list[str]]:
    """Return seal_template_ref -> [han_chars] from han-decompose components.tsv."""
    out: dict[str, list[str]] = collections.defaultdict(list)
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#") or line.startswith("component\t"):
            continue
        parts = line.split("\t")
        if len(parts) < 7:
            continue
        comp, kind, _text, rel, target, _basis, _tier = parts[:7]
        if kind == "seal" and rel == "corresponds":
            ch = han_char_from_ref(target)
            if ch and ch not in out[comp]:
                out[comp].append(ch)
    return dict(out)


def read_sealie_cuts(db_path: Path) -> tuple[
    dict[tuple[str, str, str], dict[str, Any]],
    dict[str, set[str]],
]:
    """Aggregate occurrence-level (seal_component, han_part, tier) stats from sealie_parts.sqlite."""
    con = sqlite3.connect(str(db_path))
    rows = con.execute(
        """
        SELECT seal_component, part, raw_part, tier, cp, slot
        FROM cuts
        WHERE seal_component LIKE 'u:3%' OR seal_component LIKE 'seal:%'
        """
    ).fetchall()
    con.close()

    agg: dict[tuple[str, str, str], dict[str, Any]] = {}
    template_cps: dict[str, set[str]] = collections.defaultdict(set)
    for scomp, part, raw_part, tier, cp, slot in rows:
        if scomp.startswith("seal:"):
            template_cps[scomp].add(cp)
        leaf_slot = slot.split("/")[-1] if slot else ""
        for han in dict.fromkeys((part, raw_part)):
            if not han or len(han) != 1:
                continue
            key = (scomp, han, tier)
            rec = agg.get(key)
            if rec is None:
                rec = {"count": 0, "slots": set(), "examples": []}
                agg[key] = rec
            rec["count"] += 1
            if leaf_slot:
                rec["slots"].add(leaf_slot)
            if len(rec["examples"]) < 5 and cp not in rec["examples"]:
                rec["examples"].append(cp)
    return agg, template_cps


def read_shuowen_variants(
    path: Path,
    mcjk: dict[str, list[str]],
) -> dict[str, list[tuple[str, str, str]]]:
    """Return seal_ref -> [(han_char, via_mcjk, basis)] from kanji-variants.tsv.

    Uses only non-GPL orthographic mappings:
      - (`shuowen`, `opencc`): Shuowen 隸定 ↔ modern Han (Apache-2.0)
      - (`compatibility`, `unicode-ucd`): Unicode CJK compatibility ideographs (Unicode-3.0)
    """
    mcjk_to_seals: dict[str, list[str]] = collections.defaultdict(list)
    for sref, chars in mcjk.items():
        for ch in chars:
            mcjk_to_seals[ch].append(sref)
    allowed = {
        ("shuowen", "opencc"): "shuowen-variant",
        ("compatibility", "unicode-ucd"): "compatibility-variant",
    }
    out: dict[str, list[tuple[str, str, str]]] = collections.defaultdict(list)
    seen: set[tuple[str, str]] = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#") or line.startswith("a\t"):
            continue
        parts = line.split("\t")
        if len(parts) < 4:
            continue
        a, b, rel, src = parts[0], parts[1], parts[2], parts[3]
        basis = allowed.get((rel, src))
        if not basis or len(a) != 1 or len(b) != 1 or a == b:
            continue
        for via_ch, target_ch in ((a, b), (b, a)):
            for sref in mcjk_to_seals.get(via_ch, ()):
                if (sref, target_ch) not in seen:
                    seen.add((sref, target_ch))
                    out[sref].append((target_ch, via_ch, basis))
    return dict(out)


def build_associations(
    seal_sources_path: Path,
    component_forms_path: Path,
    grapheme_families_path: Path | None = None,
    han_decompose_dir: Path | None = None,
    kanji_variants_path: Path | None = None,
) -> dict[str, Any]:
    mcjk, rads, heads = read_seal_sources(seal_sources_path)
    comp_forms = read_component_forms(component_forms_path)
    bridges = read_grapheme_bridges(grapheme_families_path) if grapheme_families_path and grapheme_families_path.exists() else {}

    hd_templates: dict[str, list[str]] = {}
    cut_agg: dict[tuple[str, str, str], dict[str, Any]] = {}
    template_cps: dict[str, set[str]] = {}
    sources: list[dict[str, Any]] = [
        {
            "id": "seal-sources",
            "file": "data/seal-sources.txt.gz",
            "sha256": sha256_file(seal_sources_path),
            "license": "Unicode-3.0",
            "role": "Direct Unicode 18.0 kSEAL_MCJK and kSEAL_Rad mappings (tier: source)",
        },
        {
            "id": "component-forms",
            "file": "data/component-forms.tsv",
            "sha256": sha256_file(component_forms_path),
            "license": "Unicode-3.0 / PD",
            "role": "Han positional/radical component forms (tier: editorial)",
        },
    ]

    if grapheme_families_path and grapheme_families_path.exists():
        sources.append(
            {
                "id": "grapheme-families",
                "file": grapheme_families_path.name,
                "sha256": sha256_file(grapheme_families_path),
                "role": "Grapheme-family bridges from Shuowen kSEAL_MCJK head forms to modern Han members (tier: editorial)",
            }
        )

    variant_bridges: dict[str, list[tuple[str, str, str]]] = {}
    if kanji_variants_path and kanji_variants_path.exists():
        variant_bridges = read_shuowen_variants(kanji_variants_path, mcjk)
        sources.append(
            {
                "id": "shuowen-variants",
                "file": kanji_variants_path.name,
                "sha256": sha256_file(kanji_variants_path),
                "license": "Apache-2.0 / Unicode-3.0",
                "role": "Shuowen 隸定 ↔ modern Han and Unicode compatibility bridges (tier: editorial)",
            }
        )

    if han_decompose_dir and han_decompose_dir.exists():
        comp_tsv = han_decompose_dir / "export" / "components.tsv"
        db_path = han_decompose_dir / "sealie_parts.sqlite"
        if comp_tsv.exists():
            hd_templates = read_han_decompose_templates(comp_tsv)
            sources.append(
                {
                    "id": "han-decompose-sealie-components",
                    "file": "export/components.tsv",
                    "sha256": sha256_file(comp_tsv),
                    "license": "OFL-1.1 / MIT",
                    "role": "Sealie reviewed shared component templates (tier: editorial)",
                }
            )
        if db_path.exists():
            cut_agg, template_cps = read_sealie_cuts(db_path)
            sources.append(
                {
                    "id": "han-decompose-sealie-cuts",
                    "file": "sealie_parts.sqlite",
                    "sha256": sha256_file(db_path),
                    "license": "OFL-1.1 / MIT",
                    "role": "Occurrence-aggregated Sealie recursive component cuts (tier: derived)",
                }
            )

    # Components keyed strictly by seal identity (`u:3Dxxx` or `seal:<template_id>`).
    components: dict[str, dict[str, Any]] = {}
    # Per-component Han links: seal_id -> han_char -> best link dict
    links: dict[str, dict[str, dict[str, Any]]] = collections.defaultdict(dict)

    def add_link(
        sref: str,
        han: str,
        basis: str,
        tier: str,
        *,
        via: str | None = None,
        count: int | None = None,
        slots: set[str] | None = None,
        examples: list[str] | None = None,
    ) -> None:
        existing = links[sref].get(han)
        if existing is None:
            entry: dict[str, Any] = {"han": han, "basis": basis, "tier": tier}
            if via:
                entry["via"] = via
            if count:
                entry["count"] = count
            if slots:
                entry["slots"] = sorted(slots)
            if examples:
                entry["examples"] = examples[:5]
            links[sref][han] = entry
            return
        # Upgrade tier if stronger, while preserving occurrence counts/slots/examples.
        if TIER_RANK[tier] < TIER_RANK[existing["tier"]]:
            existing["tier"] = tier
            existing["basis"] = basis
            if via:
                existing["via"] = via
            else:
                existing.pop("via", None)
        if count:
            existing["count"] = max(existing.get("count", 0), count)
        if slots:
            merged = set(existing.get("slots", [])) | slots
            existing["slots"] = sorted(merged)
        if examples and not existing.get("examples"):
            existing["examples"] = examples[:5]

    # 1. Source tier: all 11,328 encoded Unicode Small Seal characters.
    for sref, chars in sorted(mcjk.items()):
        cp = int(sref[2:], 16)
        comp: dict[str, Any] = {
            "id": sref,
            "script": "seal",
            "kind": "character",
            "char": chr(cp),
            "mcjk": chars,
        }
        if sref in heads:
            comp["radicalHead"] = True
        if sref in rads:
            comp["radicals"] = rads[sref]
        components[sref] = comp
        for ch in chars:
            add_link(sref, ch, "kSEAL_MCJK", "source")

    # 2. Editorial tier: grapheme-family bridges (e.g. 𠙵 → 口, 𨸏 → 阜).
    for sref, pairs in bridges.items():
        if sref not in components:
            continue
        for member, via in pairs:
            add_link(sref, member, "grapheme-family", "editorial", via=via)

    # 2b. Editorial tier: Shuowen 隸定 and Unicode compatibility bridges (e.g. 𠅃 → 衣, 𡰣 → 尸, 𡗓 → 立).
    for sref, triples in variant_bridges.items():
        if sref not in components:
            continue
        for member, via, basis in triples:
            add_link(sref, member, basis, "editorial", via=via)

    # Track Han chars that already have a direct source-tier kSEAL_MCJK mapping.
    source_han_owner: dict[str, set[str]] = collections.defaultdict(set)
    for sref, chars in mcjk.items():
        for ch in chars:
            source_han_owner[ch].add(sref)

    # 3. Editorial tier: Sealie shared component templates from han-decompose.
    for tref, han_list in sorted(hd_templates.items()):
        m = TEMPLATE_RAD_RE.match(tref)
        rad_ref = f"u:{m.group(1)}" if m else None
        slot_word = m.group(2) if m else None
        slot_code = SLOT_SHORT.get(slot_word or "", None)
        tcomp: dict[str, Any] = {
            "id": tref,
            "script": "seal",
            "kind": "template",
        }
        if rad_ref:
            tcomp["radical"] = rad_ref
        if slot_code:
            tcomp["slot"] = slot_code
        if tref in template_cps:
            tcomp["uses"] = len(template_cps[tref])
        components[tref] = tcomp
        for ch in han_list:
            add_link(
                tref,
                ch,
                "sealie-template",
                "editorial",
                slots={slot_code} if slot_code else None,
            )
            # Propagate reviewed template labels to radical heads whose kSEAL_MCJK is an archaic
            # non-BMP form (e.g. 𠅃→衣, 𡗓→立, 𣦵→歹) or for CJK radical forms (e.g. 冫→仌), without
            # attaching compound characters like 滷 onto an already-modern BMP radical head (水).
            if rad_ref and rad_ref in heads and rad_ref in components:
                owners = source_han_owner.get(ch)
                has_bmp_mcjk = any(0x4E00 <= ord(m) <= 0x9FFF for m in mcjk.get(rad_ref, ()))
                is_radical_form = (0x2E80 <= ord(ch) <= 0x2FDF) or ch == "冫"
                if (not owners or rad_ref in owners) and (not has_bmp_mcjk or is_radical_form):
                    add_link(rad_ref, ch, "sealie-template-radical", "editorial", via=tref)

    # 4. Derived tier: occurrence-aggregated cuts from han-decompose sealie_parts.sqlite.
    for (sref, han, tier), stats in sorted(cut_agg.items()):
        if sref not in components:
            if SEAL_RE.match(sref):
                cp = int(sref[2:], 16)
                components[sref] = {"id": sref, "script": "seal", "kind": "character", "char": chr(cp)}
            elif sref.startswith("seal:"):
                m = TEMPLATE_RAD_RE.match(sref)
                tcomp = {"id": sref, "script": "seal", "kind": "template"}
                if m:
                    tcomp["radical"] = f"u:{m.group(1)}"
                    if m.group(2) in SLOT_SHORT:
                        tcomp["slot"] = SLOT_SHORT[m.group(2)]
                components[sref] = tcomp
            else:
                continue
        # All links discovered from sealie_parts.sqlite cuts stay `derived` unless
        # already backed by `source` (kSEAL_MCJK) or `editorial` (components.tsv template).
        add_link(
            sref,
            han,
            "sealie-cut",
            "derived",
            count=stats["count"],
            slots=stats["slots"],
            examples=stats["examples"],
        )

    # 5. Editorial tier: expand Han positional/radical component forms (e.g. 水 → 氵, 人 → 亻).
    # Only attach to seal components that already have a source/editorial link to the canonical Han char
    # (or high-frequency derived cuts), so we don't explode unrelated entries.
    existing_links_snapshot = [
        (sref, han, dict(rec))
        for sref, hmap in links.items()
        for han, rec in hmap.items()
        if rec["tier"] in ("source", "editorial")
    ]
    for sref, han, rec in existing_links_snapshot:
        for form in comp_forms.get(han, []):
            add_link(sref, form, "component-form", "editorial", via=han)

    # Attach sorted Han lists to components and compute summary counts.
    han_seen: set[str] = set()
    tier_counts: collections.Counter[str] = collections.Counter()

    for sref, comp in components.items():
        hlist = sorted(
            links[sref].values(),
            key=lambda r: (TIER_RANK[r["tier"]], -(r.get("count") or 0), r["han"]),
        )
        comp["han"] = hlist
        for rec in hlist:
            tier_counts[rec["tier"]] += 1
            han_seen.add(rec["han"])

    return {
        "format": FORMAT_VERSION,
        "license": "Unicode-3.0 / OFL-1.1 / MIT",
        "sources": sources,
        "stats": {
            "sealComponents": len(components),
            "sealCharacters": sum(1 for c in components.values() if c["kind"] == "character"),
            "sealTemplates": sum(1 for c in components.values() if c["kind"] == "template"),
            "hanComponents": len(han_seen),
            "associations": sum(tier_counts.values()),
            "byTier": dict(tier_counts),
        },
        "components": components,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seal-sources", type=Path, default=ROOT / "data" / "seal-sources.txt.gz")
    parser.add_argument("--component-forms", type=Path, default=ROOT / "data" / "component-forms.tsv")
    parser.add_argument(
        "--grapheme-families",
        type=Path,
        default=ROOT.parent / "glyph-atlas" / "data" / "vocab" / "grapheme-families.tsv",
    )
    parser.add_argument(
        "--kanji-variants",
        type=Path,
        default=ROOT.parent / "glyph-atlas" / "data" / "vocab" / "kanji-variants.tsv",
    )
    parser.add_argument(
        "--han-decompose-dir",
        type=Path,
        default=Path.home() / ".cache" / "han-decompose" / "sealie",
    )
    parser.add_argument("--out", type=Path, default=ROOT / "data" / "seal-component-associations.json.gz")
    args = parser.parse_args()

    doc = build_associations(
        args.seal_sources,
        args.component_forms,
        args.grapheme_families if args.grapheme_families.exists() else None,
        args.han_decompose_dir if args.han_decompose_dir.exists() else None,
        args.kanji_variants if args.kanji_variants.exists() else None,
    )
    payload = (json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    args.out.write_bytes(gzip.compress(payload, mtime=0))
    print(f"Wrote {args.out} ({args.out.stat().st_size:,} bytes): {doc['stats']}")


if __name__ == "__main__":
    main()
