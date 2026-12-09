# Small Seal Component Associations

`data/seal-component-associations.json.gz` records many-to-many correspondences between Small Seal
(小篆) components and modern (隸定) Han components.

## Data model

Every component is keyed by its Small Seal identity (`script: "seal"`), never by a Han character:

- **Encoded characters (`u:3Dxxx`)**: the 11,328 Unicode 18.0 Small Seal code points (`U+3D000–U+3FC3F`).
- **Positional templates (`seal:<id>`)**: reviewed shared component templates from Sealie exported by
  `han-decompose` (`components.tsv`), carrying their Shuowen radical reference (`radical`) and slot (`L`, `R`, `T`, `B`).

Each link from a Small Seal component to a Han component records its provenance `tier` and `basis`:

| Tier | Basis | Meaning |
| --- | --- | --- |
| `source` | `kSEAL_MCJK` | Direct Unicode 18.0 `SealSources.txt` modern CJK correspondence |
| `editorial` | `sealie-template` | Reviewed Sealie shared component template from `han-decompose` |
| `editorial` | `grapheme-family` | Bridge from a Shuowen `kSEAL_MCJK` head form (e.g. `𠙵`, `𨸏`) to modern family members (`口`, `阜`) |
| `editorial` | `component-form` | Han positional/radical component form from `data/component-forms.tsv` (e.g. `氵` via `水`) |
| `derived` | `sealie-cut` | Occurrence-aggregated recursive cuts from `han-decompose` (`sealie_parts.sqlite`), with `count`, `slots`, and sample `examples` |

## Reader API

```js
import { createSealAssociations } from 'ids-input/adapter'

const index = createSealAssociations(doc)
index.forHan('月') // seal 月 (u:3E37E, source) + seal 肉 templates (u:3DBC8, derived)
index.forHan('口', { tiers: ['editorial'] }) // u:3D374 via 𠙵 + left-mouth templates
index.forSeal('𽍴') // { id: 'u:3D374', han: [{ han: '𠙵', tier: 'source' }, { han: '口', tier: 'editorial', via: '𠙵' }] }
```

## Reconstructed Small Seal IDS (`hanToSealIds`)

`hanToSealIds(sequence, associations, { expand })` converts a modern Han IDS into a reconstructed
Small Seal IDS (`擬構篆形`) for unencoded Small Seal composition, disambiguating positional `阝`
(`阜` at left vs `邑` at right), surfacing many-to-many alternatives (such as `月` → `肉`), and
always tagging results with `reconstructed: true` so synthesized forms remain distinct from
attested rubbings and editions.

## Rebuilding

```sh
python3 scripts/build_seal_associations.py \
  --grapheme-families ../glyph-atlas/data/vocab/grapheme-families.tsv \
  --han-decompose-dir ~/.cache/han-decompose/sealie
```

`--grapheme-families` and `--han-decompose-dir` are optional; omitting them rebuilds the `source`
and `component-form` layers from bundled files alone. Input SHA-256 digests are recorded in the
output `sources` manifest.
