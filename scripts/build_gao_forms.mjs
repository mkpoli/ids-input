// The characters BabelStone describes with 告 or 吿, at any depth, and the picker's drawing of each
// stem of 告 in the sans face: `src/core/gao-hosts.json` and `src/core/gao-icons.json`.
//
//     bun scripts/build_gao_forms.mjs
import { gunzipSync } from 'node:zlib'
import { readFile, writeFile } from 'node:fs/promises'
import { compose, fromUrl } from '@han-compose/composer'
import { isSupersededDescription } from '../src/core/ids-disambiguations.js'
import { leaves, parse } from '../src/core/ids.js'
import { GAO_FORMS } from '../src/core/variation-families.js'
import { COMPOSER_BASE } from '../demo/lib/composer.js'

const root = new URL('../', import.meta.url)
const corpus = JSON.parse(gunzipSync(await readFile(new URL('data/ids-corpus.json.gz', root))).toString())
const column = name => corpus.descriptions.columns.indexOf(name)
const [subjectAt, textAt, provAt] = ['subject', 'text', 'prov'].map(column)
const babelstone = corpus.sources.findIndex(source => source.id === 'babelstone')

/** @type {Map<string, string[][]>} The leaves and text of each description, by character. */
const described = new Map()
for (const row of corpus.descriptions.rows) {
  const code = /^ucs:([0-9A-F]+)$/i.exec(row[subjectAt])
  if (!code || !row[provAt].includes(babelstone)) continue
  const char = String.fromCodePoint(parseInt(code[1], 16)), text = row[textAt]
  const { tree, problem } = parse(text)
  if (problem || !tree || text === char || isSupersededDescription(char, text)) continue
  const parts = leaves(tree).map(leaf => leaf.char)
  described.set(char, [...(described.get(char) ?? []), [text, ...parts]])
}

/** @type {Map<string, string>} */
const hosts = new Map()
const holds = new Set(['告', '吿'])
for (let grew = true; grew;) {
  grew = false
  for (const [char, rows] of described) {
    if (holds.has(char)) continue
    const found = rows.find(([, ...parts]) => parts.some(part => holds.has(part)))
    if (!found) continue
    hosts.set(char, found[0])
    holds.add(char)
    grew = true
  }
}
const source = corpus.sources[babelstone]
const descriptions = Object.fromEntries([...hosts].sort(([a], [b]) => a.codePointAt(0) - b.codePointAt(0)))
await writeFile(new URL('src/core/gao-hosts.json', root),
  JSON.stringify({ source: `${source.title} (${source.date}, ${source.licence})`, descriptions }) + '\n')

const face = fromUrl(COMPOSER_BASE)
/** @type {Record<string, { viewBox: string, d: string }>} */
const icons = {}
for (const form of GAO_FORMS) icons[form.id] = { viewBox: '0 0 1000 1000', d: (await compose(face, form.text)).d }
await writeFile(new URL('src/core/gao-icons.json', root), JSON.stringify(icons, null, 2) + '\n')
console.log(`${hosts.size} characters, ${Object.keys(icons).length} drawings`)
