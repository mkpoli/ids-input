# Open Small Seal data

Non-GPL Small Seal (小篆) component associations and derived recursive Ideographic Description
Sequences (IDS) for Unicode 18.0 Small Seal (`U+3D000–U+3FC3F`).

CHISE's Jiguge Small Seal descriptions are GPL-2.0-or-later and remain separate in
`data/small-seal.json.gz`. The files listed here carry only permissive sources (Unicode-3.0,
Public Domain, MIT, and SIL OFL 1.1).

The format is `ids-input/open-seal`, version 1.

## Counts

- **11,499** Small Seal components (11,328 Unicode 18.0 Seal characters + 171 reviewed Sealie templates)
- **44,880** Han↔Small Seal links (11,328 `source`, 33,536 `editorial`, 16 `derived`)
- **8,230** strict all-Small-Seal recursive IDS descriptions (1 `editorial`, 8,229 `derived`)

## Files

| File | |
| --- | --- |
| `seal-component-associations.json.gz` | Seal-keyed many-to-many Han↔Small Seal component associations with provenance tiers (`source`, `editorial`, `derived`). |
| `seal-ids.tsv.gz` | Recursive all-Small-Seal IDS descriptions (`U+3D000–U+3FC3F`), with `tier`, `basis`, and `min_sim`. |
| `manifest.json` | Counts, file sizes, SHA-256 digests, and source licences. |

## Use the files

Start from `manifest.json` and read the gzipped JSON and TSV it lists directly. Do not scrape the
rendered workshop pages.

## Provenance tiers

- `source`: Direct Unicode 18.0 `kSEAL_MCJK` correspondence from `SealSources.txt`.
- `editorial`: Reviewed Sealie shared templates, Shuowen grapheme-family bridges, and positional component forms.
- `derived`: Occurrence-aggregated recursive cuts from `han-decompose`'s Sealie centerline database.

## Licences

Each source keeps its own terms:

- Unicode 18.0 `SealSources.txt`: Unicode License v3 (`Unicode-3.0`)
- BabelStone IDS / component forms: Public Domain
- `han-decompose` Sealie cuts and templates: MIT / SIL Open Font License 1.1 (`MIT AND OFL-1.1`)

## Rebuild

`bun scripts/build_open_seal.mjs` refreshes `manifest.json` and `README.md` from
`data/seal-component-associations.json.gz` and `data/seal-ids.tsv.gz`. Add `--check` to fail when
a committed file differs.

## Cite

IDS Input. Open Small Seal data, version 1. <https://ids.mkpo.li/open-data#small-seal>
