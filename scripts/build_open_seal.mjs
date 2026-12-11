// Build data/open-seal: manifest.json and README.md for the non-GPL Small Seal open datasets
// (`data/seal-component-associations.json.gz` and `data/seal-ids.tsv.gz`).
//
//   bun scripts/build_open_seal.mjs [--check]
//
// The compressed tables stay in `data/` without duplication; `demo/vite.config.js` serves and
// publishes them alongside `data/open-seal/manifest.json` and `README.md` under `/data/open-seal/`.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'

const CHECK = process.argv.includes('--check')
const DATA = new URL('../data/', import.meta.url)
const OUT = new URL('../data/open-seal/', import.meta.url)

/** @param {Buffer} buf */
const sha256 = buf => createHash('sha256').update(buf).digest('hex')

const assocRaw = await readFile(new URL('seal-component-associations.json.gz', DATA))
const assocDoc = JSON.parse(gunzipSync(assocRaw).toString('utf8'))

const idsRaw = await readFile(new URL('seal-ids.tsv.gz', DATA))
const idsLines = gunzipSync(idsRaw).toString('utf8').split('\n').filter(line => line && !line.startsWith('#'))

const sealEntries = Object.values(assocDoc.components)
let encodedComponents = 0
let templateComponents = 0
const linksByTier = { source: 0, editorial: 0, derived: 0 }
for (const entry of sealEntries) {
  if (entry.kind === 'character') encodedComponents++
  else templateComponents++
  for (const link of entry.han ?? []) {
    if (link.tier in linksByTier) linksByTier[link.tier]++
  }
}

let idsEditorial = 0
let idsDerived = 0
for (const line of idsLines) {
  const cols = line.split('\t')
  if (cols[0] === 'char') continue
  const tier = cols[2]
  if (tier === 'editorial') idsEditorial++
  else if (tier === 'derived') idsDerived++
}

const counts = {
  components: sealEntries.length,
  encoded: encodedComponents,
  templates: templateComponents,
  links: linksByTier.source + linksByTier.editorial + linksByTier.derived,
  linksByTier,
  descriptions: idsEditorial + idsDerived,
  descriptionsByTier: { editorial: idsEditorial, derived: idsDerived },
}

const sources = [
  {
    key: 'unicode-seal',
    name: 'Unicode 18.0 Small Seal (SealSources.txt / kSEAL_MCJK)',
    url: 'https://www.unicode.org/Public/18.0.0/',
    licence: {
      spdx: 'Unicode-3.0',
      url: 'https://www.unicode.org/license.txt',
    },
  },
  {
    key: 'babelstone',
    name: 'BabelStone IDS and component-forms tables',
    url: 'https://www.babelstone.co.uk/CJK/IDS.TXT',
    licence: {
      name: 'Public Domain',
      url: 'https://creativecommons.org/publicdomain/zero/1.0/',
    },
  },
  {
    key: 'sealie',
    name: 'Sealie font and han-decompose Small Seal component cuts',
    url: 'https://github.com/mkpoli/han-decompose',
    licence: {
      spdx: 'MIT AND OFL-1.1',
      url: 'https://opensource.org/license/mit',
    },
  },
]

const readme = `# Open Small Seal data

Non-GPL Small Seal (小篆) component associations and derived recursive Ideographic Description
Sequences (IDS) for Unicode 18.0 Small Seal (\`U+3D000–U+3FC3F\`).

CHISE's Jiguge Small Seal descriptions are GPL-2.0-or-later and remain separate in
\`data/small-seal.json.gz\`. The files listed here carry only permissive sources (Unicode-3.0,
Public Domain, MIT, and SIL OFL 1.1).

The format is \`ids-input/open-seal\`, version 1.

## Counts

- **${counts.components.toLocaleString('en')}** Small Seal components (${counts.encoded.toLocaleString('en')} Unicode 18.0 Seal characters + ${counts.templates.toLocaleString('en')} reviewed Sealie templates)
- **${counts.links.toLocaleString('en')}** Han↔Small Seal links (${counts.linksByTier.source.toLocaleString('en')} \`source\`, ${counts.linksByTier.editorial.toLocaleString('en')} \`editorial\`, ${counts.linksByTier.derived.toLocaleString('en')} \`derived\`)
- **${counts.descriptions.toLocaleString('en')}** strict all-Small-Seal recursive IDS descriptions (${counts.descriptionsByTier.editorial.toLocaleString('en')} \`editorial\`, ${counts.descriptionsByTier.derived.toLocaleString('en')} \`derived\`)

## Files

| File | |
| --- | --- |
| \`seal-component-associations.json.gz\` | Seal-keyed many-to-many Han↔Small Seal component associations with provenance tiers (\`source\`, \`editorial\`, \`derived\`). |
| \`seal-ids.tsv.gz\` | Recursive all-Small-Seal IDS descriptions (\`U+3D000–U+3FC3F\`), with \`tier\`, \`basis\`, and \`min_sim\`. |
| \`manifest.json\` | Counts, file sizes, SHA-256 digests, and source licences. |

## Use the files

Start from \`manifest.json\` and read the gzipped JSON and TSV it lists directly. Do not scrape the
rendered workshop pages.

## Provenance tiers

- \`source\`: Direct Unicode 18.0 \`kSEAL_MCJK\` correspondence from \`SealSources.txt\`.
- \`editorial\`: Reviewed Sealie shared templates, Shuowen grapheme-family bridges, and positional component forms.
- \`derived\`: Occurrence-aggregated recursive cuts from \`han-decompose\`'s Sealie centerline database.

## Licences

Each source keeps its own terms:

- Unicode 18.0 \`SealSources.txt\`: Unicode License v3 (\`Unicode-3.0\`)
- BabelStone IDS / component forms: Public Domain
- \`han-decompose\` Sealie cuts and templates: MIT / SIL Open Font License 1.1 (\`MIT AND OFL-1.1\`)

## Rebuild

\`bun scripts/build_open_seal.mjs\` refreshes \`manifest.json\` and \`README.md\` from
\`data/seal-component-associations.json.gz\` and \`data/seal-ids.tsv.gz\`. Add \`--check\` to fail when
a committed file differs.

## Cite

IDS Input. Open Small Seal data, version 1. <https://ids.mkpo.li/open-data#small-seal>
`

const readmeBuf = Buffer.from(readme, 'utf8')
const manifest = {
  format: 'ids-input/open-seal',
  version: 1,
  counts,
  sources,
  files: [
    {
      name: 'seal-component-associations.json.gz',
      bytes: assocRaw.byteLength,
      sha256: sha256(assocRaw),
      type: 'application/gzip',
    },
    {
      name: 'seal-ids.tsv.gz',
      bytes: idsRaw.byteLength,
      sha256: sha256(idsRaw),
      type: 'application/gzip',
    },
    {
      name: 'README.md',
      bytes: readmeBuf.byteLength,
      sha256: sha256(readmeBuf),
      type: 'text/markdown',
    },
  ],
}

const outputs = {
  'README.md': readme,
  'manifest.json': JSON.stringify(manifest, null, 2) + '\n',
}

if (CHECK) {
  let changed = false
  for (const [name, content] of Object.entries(outputs)) {
    let committed = ''
    try { committed = await readFile(new URL(name, OUT), 'utf8') } catch {}
    if (committed !== content) {
      console.error(`data/open-seal/${name} is stale`)
      changed = true
    }
  }
  if (changed) process.exit(1)
  console.log(`open seal: ${counts.components} components, ${counts.links} links, ${counts.descriptions} descriptions, unchanged`)
} else {
  await mkdir(OUT, { recursive: true })
  for (const [name, content] of Object.entries(outputs)) await writeFile(new URL(name, OUT), content)
  console.log(`open seal: ${counts.components} components, ${counts.links} links, ${counts.descriptions} descriptions`)
}
