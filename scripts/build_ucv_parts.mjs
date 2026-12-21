// The parts in which two forms of a UCV entry differ, read from their BabelStone descriptions.
//
//   bun scripts/build_ucv_parts.mjs
//
// UCV 184 lists 黑 and 黒. BabelStone describes them as ⿱{68}灬 and ⿱里灬, which differ in one
// part only: {68} and 里 above 灬. A host whose description takes 黑 apart (黙 ⿱⿰里犬灬, 𭴬 ⿱里火)
// holds that part in the same frame, so the entry's choice reaches it there. Each row is
// `[entry, a, b, frame]`: the frame is the rest of the form's description with ⬚ where the part
// stands. Descriptions BabelStone marks Z (a form no source uses) are not read. A numbered part is
// written by its identifier (&X-00067;) as `data/han-part-index.json.gz` spells it, and `names`
// maps every other spelling the index gives it to that identifier. `listed` gives, for an entry of
// level 2, the characters it lists as unified: its rows hold only in those.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { isNode, parse, write } from '../src/core/ids.js'

const data = new URL('../data/', import.meta.url)
const ucv = JSON.parse(readFileSync(new URL('ucv.json', data), 'utf8'))
const index = JSON.parse(gunzipSync(readFileSync(new URL('han-part-index.json.gz', data))).toString())

/** @type {Map<string, string[]>} */
const described = new Map()
for (const line of gunzipSync(readFileSync(new URL('babelstone-ids.tsv.gz', data))).toString().split('\n')) {
  if (!line || line.startsWith('#')) continue
  const [char, sequences] = line.split('\t')
  for (const token of sequences.split(' ')) {
    const [, text, regions] = /^(.*?)(?:\(([^)]*)\))?$/u.exec(token) ?? []
    if (!text || regions?.startsWith('Z')) continue
    described.set(char, [...described.get(char) ?? [], text])
  }
}

/** Every spelling of an unencoded part, mapped to its identifier. @type {Record<string, string>} */
const names = {}
for (const part of index.parts) {
  if (part.kind !== 'unencoded') continue
  for (const spelling of part.spellings) if (spelling.text !== part.head) names[spelling.text] = part.head
}
/** @param {import('../src/core/ids.js').Part} tree @returns {import('../src/core/ids.js').Part} */
const named = tree => isNode(tree) ? { ...tree, parts: tree.parts.map(named) } : tree === null ? null : names[tree] ?? tree

/** The one part in which two trees differ, as its path and both sides; null where they differ in
 * shape or in more than one part.
 * @param {import('../src/core/ids.js').Part} a @param {import('../src/core/ids.js').Part} b
 * @returns {{ path: number[], a: import('../src/core/ids.js').Part, b: import('../src/core/ids.js').Part } | null} */
function difference(a, b, path = /** @type {number[]} */ ([])) {
  if (write(a) === write(b)) return null
  if (!isNode(a) || !isNode(b) || a.op !== b.op || a.parts.length !== b.parts.length) return { path, a, b }
  const found = a.parts.flatMap((part, i) => {
    const one = difference(part, b.parts[i], [...path, i])
    return one ? [one] : []
  })
  return found.length === 1 ? found[0] : { path, a, b }
}

/** @param {import('../src/core/ids.js').Part} tree @param {number[]} path @returns {import('../src/core/ids.js').Part} */
const hollow = (tree, path) => !path.length ? null
  : isNode(tree) ? { ...tree, parts: tree.parts.map((part, i) => i === path[0] ? hollow(part, path.slice(1)) : part) } : tree

/** @type {Map<string, [string, string, string, string]>} */
const rows = new Map()
for (const entry of ucv.entries) {
  if (entry.kind !== 'unifiable') continue
  const chars = [...new Set(entry.forms.map(form => form.text).filter(text => text && [...text].length === 1))]
  for (let i = 0; i < chars.length; i++) for (let j = i + 1; j < chars.length; j++) {
    for (const left of described.get(chars[i]) ?? []) for (const right of described.get(chars[j]) ?? []) {
      const a = parse(left).tree, b = parse(right).tree
      if (a == null || b == null || !isNode(a) || !isNode(b)) continue
      const found = difference(named(a), named(b))
      // A difference of the whole description is the entry itself, which its own forms offer.
      if (!found || !found.path.length) continue
      const frame = write(hollow(named(a), found.path))
      const [x, y] = [write(found.a), write(found.b)].sort()
      rows.set([entry.id, x, y, frame].join('\t'), [entry.id, x, y, frame])
    }
  }
}
const parts = [...rows.values()].sort((p, q) => p.join('\t') < q.join('\t') ? -1 : 1)
const listed = Object.fromEntries(ucv.entries.filter(entry => entry.level !== 1 && parts.some(([id]) => id === entry.id))
  .map(entry => [entry.id, (entry.unified ?? []).join('')]))
const used = parts.flatMap(([, a, b, frame]) => [a, b, frame]).join('')
const kept = Object.fromEntries(Object.entries(names).filter(([, id]) => used.includes(id)).sort())
writeFileSync(new URL('ucv-parts.json', data), JSON.stringify({
  source: 'IRG UCV (data/ucv.json) and BabelStone IDS (data/babelstone-ids.tsv.gz); scripts/build_ucv_parts.mjs',
  names: kept, listed, parts,
}, null, 0).replace(/\],\[/g, '],\n[') + '\n')
console.log(`${parts.length} parts of ${new Set(parts.map(([id]) => id)).size} entries`)
