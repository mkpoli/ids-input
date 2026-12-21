# Derived Small Seal IDS (`data/seal-ids.tsv.gz`)

`data/seal-ids.tsv.gz` provides recursive Ideographic Description Sequences (IDS) for Unicode 18.0
Small Seal characters (`U+3D000–U+3FC3F`), built from `han-decompose`'s Sealie centerline cuts
(`sealie_parts.sqlite`) and `data/seal-component-associations.json.gz`.

## Guarantees

Every row in `data/seal-ids.tsv.gz` is machine-validated by `scripts/build_seal_ids.py`:

- **Strict Small Seal leaves:** every non-operator code point lies in `U+3D000–U+3FC3F` (no modern
  Han fallback or CJK stroke leaks).
- **No self-references:** no character appears inside its own decomposition.
- **Explicit provenance:** each row carries `tier` (`editorial` when every leaf comes from a
  reviewed Sealie shared template; `derived` otherwise), `basis`, and `min_sim` (the lowest
  cut-prototype similarity across its leaves).
- **Non-GPL:** built from `data/seal-component-associations.json.gz`, `data/babelstone-ids.tsv.gz`,
  and `han-decompose`'s Sealie SQLite export (Unicode-3.0 / PD / OFL-1.1 / MIT).

## Adapter usage

```js
import { babelStoneAdapter, parseSealIdsTable } from 'ids-input/adapter'
import sealIds from 'ids-input/data/seal-ids.tsv.gz?url'

const adapter = babelStoneAdapter({ smallSeal: sealData, sealIds })
```

When both `smallSeal` (CHISE Jiguge, `source` tier) and `sealIds` (`sealie`, `derived`/`editorial`
tier) are passed, CHISE descriptions remain first and `sealIds` supplies alternatives or fills the
8,000+ characters CHISE leaves unresolved.

## Rebuilding

```sh
python3 scripts/build_seal_ids.py \
  --sealie-db ~/.cache/han-decompose/sealie/sealie_parts.sqlite
```
