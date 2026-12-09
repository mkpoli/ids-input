#!/usr/bin/env python3
"""Build data/seal-ids.tsv.gz: recursive Small Seal IDS derived from han-decompose Sealie cuts
and data/seal-component-associations.json.gz.

Every emitted description is strictly validated:
  - parseable IDS tree within the 256-code-point limit
  - every leaf is an encoded Unicode 18.0 Small Seal character (U+3D000–U+3FC3F)
  - no direct self-reference
  - explicit provenance (`tier`: editorial | derived, `basis`, `min_sim`)

Run:
  python3 scripts/build_seal_ids.py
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
FORMAT_HEADER = "# format=ids-input/seal-ids@1"
ARITY: dict[str, int] = {
    **{c: 2 for c in "⿰⿱⿴⿵⿶⿷⿸⿹⿺⿻⿼⿽㇯"},
    **{c: 3 for c in "⿲⿳"},
    **{c: 1 for c in "⿾⿿㇯"},
}
# Ensure ㇯ stays binary (already 2 above, keep explicit)
ARITY["㇯"] = 2
ARITY["〾"] = 1
LONGEST = 256
TOKEN_RE = re.compile(r"\{\d+\}|.")


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def is_seal_cp(cp: int) -> bool:
    return 0x3D000 <= cp <= 0x3FC3F


def parse_ids(text: str) -> Any:
    toks = TOKEN_RE.findall(text)
    if not toks:
        return None

    def go(i: int) -> tuple[Any, int]:
        c = toks[i]
        if c in ARITY:
            children = []
            j = i + 1
            for _ in range(ARITY[c]):
                node, j = go(j)
                children.append(node)
            return (c, children), j
        return c, i + 1

    try:
        tree, end = go(0)
    except IndexError:
        return None
    return tree if end == len(toks) else None


def is_valid_seal_ids(char: str, seq: str) -> bool:
    if not seq or len(seq) > LONGEST:
        return False
    tree = parse_ids(seq)
    if not isinstance(tree, tuple):
        return False
    for ch in seq:
        if ch in ARITY:
            continue
        if ch == char or not is_seal_cp(ord(ch)):
            return False
    return True


def load_modern_ids(path: Path) -> dict[str, list[str]]:
    raw = gzip.decompress(path.read_bytes()).decode("utf-8") if path.suffix == ".gz" else path.read_text("utf-8")
    table: dict[str, list[str]] = {}
    for line in raw.splitlines():
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        ch = parts[0]
        seqs = [re.sub(r"\([^)]*\)$", "", s) for s in parts[1].split() if s]
        table[ch] = seqs
    return table


def build_seal_ids_rows(
    assoc_doc: dict[str, Any],
    modern_ids: dict[str, list[str]],
    sealie_db: Path,
) -> list[tuple[str, str, str, str, float, str]]:
    """Return sorted rows of (seal_char, seal_ids, tier, basis, min_sim, modern)."""
    components: dict[str, dict[str, Any]] = assoc_doc["components"]

    # Map Han char -> unambiguous best encoded seal char (source > editorial).
    han_cands: dict[str, list[tuple[int, str, str]]] = collections.defaultdict(list)
    # Map seal radical ref -> set of Han chars linked to it (for radical disambiguation).
    seal_han_set: dict[str, set[str]] = collections.defaultdict(set)
    # Map template ref -> radical seal char.
    tpl_to_char: dict[str, str] = {}

    for sref, comp in components.items():
        if comp["kind"] == "character" and "char" in comp:
            for link in comp.get("han", []):
                han = link["han"]
                seal_han_set[sref].add(han)
                if link["tier"] in ("source", "editorial"):
                    rank = 0 if link["tier"] == "source" else 1
                    han_cands[han].append((rank, sref, comp["char"]))
        elif comp["kind"] == "template" and "radical" in comp:
            rad = components.get(comp["radical"])
            if rad and "char" in rad:
                tpl_to_char[sref] = rad["char"]

    best_han: dict[str, str] = {}
    for han, cands in han_cands.items():
        cands.sort()
        top_rank = cands[0][0]
        top = [c for c in cands if c[0] == top_rank]
        if len(top) == 1:
            best_han[han] = top[0][2]

    # Pre-index each seal character's Shuowen radical head refs (e.g. "6.3D06D" -> "u:3D06D").
    rad_heads_of: dict[str, list[str]] = {}
    for sref, comp in components.items():
        if comp["kind"] == "character" and comp.get("radicals"):
            rheads = []
            for tok in comp["radicals"]:
                if "." in tok:
                    rheads.append(f"u:{tok.split('.')[1]}")
            if rheads:
                rad_heads_of[sref] = rheads

    con = sqlite3.connect(str(sealie_db))
    by_cp: dict[str, dict[str, tuple[str, str, str, str, float]]] = collections.defaultdict(dict)
    cp_meta: dict[str, tuple[str, str]] = {}
    for cp, modern, ids_str, part, raw_part, scomp, path, tier, psim in con.execute(
        "SELECT cp, modern, ids, part, raw_part, seal_component, path, tier, proto_sim FROM cuts"
    ):
        by_cp[cp][path] = (part, raw_part, scomp, tier, float(psim))
        cp_meta[cp] = (modern, ids_str)
    con.close()

    def resolve_leaf(cp_self: str, part: str, raw_part: str, scomp: str, tier: str) -> tuple[str, str] | None:
        self_ref = f"u:{cp_self}"
        self_ch = chr(int(cp_self, 16))
        # 1. Reviewed Sealie template (editorial)
        if scomp in tpl_to_char and tpl_to_char[scomp] != self_ch:
            return tpl_to_char[scomp], ("editorial" if tier == "editorial" else "derived")
        # 2. Disambiguate against the host character's own Shuowen radical (e.g. 玉 u:3D06D vs 王 u:3D068)
        for rref in rad_heads_of.get(self_ref, ()):
            if rref != self_ref and (part in seal_han_set[rref] or raw_part in seal_han_set[rref]):
                rad_comp = components.get(rref)
                if rad_comp and "char" in rad_comp:
                    return rad_comp["char"], "derived"
        # 3. Direct encoded Small Seal code point from han-decompose
        if scomp.startswith("u:"):
            try:
                cp_val = int(scomp[2:], 16)
            except ValueError:
                cp_val = -1
            if is_seal_cp(cp_val) and chr(cp_val) != self_ch:
                return chr(cp_val), "derived"
        # 4. Unambiguous source/editorial bridge from seal-component-associations.json.gz
        for h in (raw_part, part):
            if h in best_han and best_han[h] != self_ch:
                return best_han[h], "derived"
        return None

    rows: list[tuple[str, str, str, str, float, str]] = []
    for cp in sorted(by_cp, key=lambda x: int(x, 16)):
        cp_int = int(cp, 16)
        if not is_seal_cp(cp_int):
            continue
        seal_ch = chr(cp_int)
        modern, root_ids = cp_meta[cp]
        root_tree = parse_ids(root_ids)
        if not isinstance(root_tree, tuple):
            continue
        op, children = root_tree
        nodes = by_cp[cp]

        def build_node(path: str) -> tuple[str, list[str], list[float]] | None:
            rec = nodes.get(path)
            if rec is None:
                return None
            part, raw_part, scomp, tier, psim = rec
            leaf = resolve_leaf(cp, part, raw_part, scomp, tier)
            if leaf is not None:
                ch, leaf_tier = leaf
                return ch, [leaf_tier], [psim]
            child_paths = sorted(
                (p for p in nodes if p.startswith(path + ".") and p.count(".") == path.count(".") + 1),
                key=lambda x: int(x.split(".")[-1]),
            )
            if not child_paths:
                return None
            sub_tree = None
            for cand_h in (raw_part, part):
                for s in modern_ids.get(cand_h, ()):
                    t = parse_ids(s)
                    if isinstance(t, tuple) and len(t[1]) == len(child_paths):
                        sub_tree = t
                        break
                if sub_tree is not None:
                    break
            if sub_tree is None:
                return None
            sub_op, sub_ch = sub_tree
            out_s = [sub_op]
            out_tiers: list[str] = []
            out_sims: list[float] = []
            for idx in range(len(sub_ch)):
                res = build_node(f"{path}.{idx}")
                if res is None:
                    return None
                s_part, t_part, p_part = res
                out_s.append(s_part)
                out_tiers.extend(t_part)
                out_sims.extend(p_part)
            return "".join(out_s), out_tiers, out_sims

        parts_s = [op]
        all_tiers: list[str] = []
        all_sims: list[float] = []
        ok = True
        for idx in range(len(children)):
            res = build_node(str(idx))
            if res is None:
                ok = False
                break
            s_part, t_part, p_part = res
            parts_s.append(s_part)
            all_tiers.extend(t_part)
            all_sims.extend(p_part)
        if not ok:
            continue
        seq = "".join(parts_s)
        if not is_valid_seal_ids(seal_ch, seq):
            continue
        row_tier = "editorial" if all(t == "editorial" for t in all_tiers) else "derived"
        row_basis = "sealie-template" if row_tier == "editorial" else "sealie-cut"
        min_sim = round(min(all_sims), 3) if all_sims else 0.0
        rows.append((seal_ch, seq, row_tier, row_basis, min_sim, modern))

    return rows


def format_tsv(
    rows: list[tuple[str, str, str, str, float, str]],
    sources: list[str],
) -> str:
    lines = [
        FORMAT_HEADER,
        "# license=Unicode-3.0 / OFL-1.1 / MIT",
        *[f"# source={s}" for s in sources],
        "char\tids\ttier\tbasis\tmin_sim\tmodern",
    ]
    for ch, seq, tier, basis, min_sim, modern in rows:
        lines.append(f"{ch}\t{seq}\t{tier}\t{basis}\t{min_sim:.3f}\t{modern}")
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--associations",
        type=Path,
        default=ROOT / "data" / "seal-component-associations.json.gz",
    )
    parser.add_argument(
        "--modern-ids",
        type=Path,
        default=ROOT / "data" / "babelstone-ids.tsv.gz",
    )
    parser.add_argument(
        "--sealie-db",
        type=Path,
        default=Path.home() / ".cache" / "han-decompose" / "sealie" / "sealie_parts.sqlite",
    )
    parser.add_argument("--out", type=Path, default=ROOT / "data" / "seal-ids.tsv.gz")
    args = parser.parse_args()

    assoc_doc = json.loads(gzip.decompress(args.associations.read_bytes()).decode("utf-8"))
    modern_ids = load_modern_ids(args.modern_ids)
    rows = build_seal_ids_rows(assoc_doc, modern_ids, args.sealie_db)
    sources = [
        f"seal-component-associations.json.gz sha256:{sha256_file(args.associations)}",
        f"babelstone-ids.tsv.gz sha256:{sha256_file(args.modern_ids)}",
        f"sealie_parts.sqlite sha256:{sha256_file(args.sealie_db)}",
    ]
    payload = format_tsv(rows, sources).encode("utf-8")
    args.out.write_bytes(gzip.compress(payload, mtime=0))
    ed = sum(1 for r in rows if r[2] == "editorial")
    der = len(rows) - ed
    print(f"Wrote {args.out} ({args.out.stat().st_size:,} bytes): {len(rows)} rows (editorial={ed}, derived={der})")


if __name__ == "__main__":
    main()
