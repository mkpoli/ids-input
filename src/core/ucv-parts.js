// @ts-check
// The parts in which two forms of a UCV entry differ (`data/ucv-parts.json`, built by
// `scripts/build_ucv_parts.mjs`), offered wherever a description holds such a part in the same frame:
// 黑 ⿱&X-00067;灬 and 黒 ⿱里灬 differ in &X-00067; and 里 above 灬, so 黙 ⿱⿰里犬灬 may write its 里
// as &X-00067;, and 𭴬 ⿱里火 too, 火 being the full form of 灬 at the bottom.
import { fullFormFamilies } from '@han-compose/composer/full-forms'
import table from '../../data/ucv-parts.json' with { type: 'json' }
import { isNode, parse, partAt, replaceAt, write } from './ids.js'

/** @typedef {import('./ids.js').Part} Part */
/** @typedef {{ entry: string, from: string, to: string, frame: string, path: number[], tree: Part }} PartChoice */

const names = /** @type {Record<string, string>} */ (table.names)
/** For an entry of level 2, the characters it holds in (UCV 186 東/柬: 欄, 煉, 練). */
const listed = new Map(Object.entries(/** @type {Record<string, string>} */ (table.listed)).map(([entry, chars]) => [entry, new Set(chars)]))
/** A part's spelling with every numbered part written by its identifier. @param {string} text */
const named = text => text.replace(/\{\d+\}/g, name => names[name] ?? name)

/** How far inside the frame's open place the part may stand: 里 is one step inside ⿰里犬 in 黙. */
const SPREAD = 2

/** Each row's frame read once, with the path of its open place. */
const rows = /** @type {[string, string, string, string][]} */ (table.parts).flatMap(([entry, a, b, frame]) => {
  const tree = parse(frame, { open: true }).tree
  const hole = tree === undefined ? null : holeOf(tree)
  return tree === undefined || hole === null ? [] : [{ entry, a, b, frame, tree, hole }]
})
/** @type {Map<string, typeof rows>} */
const bySide = new Map()
/** Every part each entry's rows name, in any frame. @type {Map<string, Set<string>>} */
const sides = new Map()
for (const row of rows) for (const side of [row.a, row.b]) {
  bySide.set(side, [...bySide.get(side) ?? [], row])
  sides.set(row.entry, (sides.get(row.entry) ?? new Set()).add(side))
}

/** @param {Part} tree @param {number[]} [path] @returns {number[] | null} */
function holeOf(tree, path = []) {
  if (tree === null) return path
  if (!isNode(tree)) return null
  for (let i = 0; i < tree.parts.length; i++) {
    const found = holeOf(tree.parts[i], [...path, i])
    if (found) return found
  }
  return null
}

const PLACES = /** @type {Record<string, string[]>} */ ({ '⿰': ['L', 'R'], '⿲': ['L', '', 'R'], '⿱': ['T', 'B'], '⿳': ['T', '', 'B'] })
/** The families a component and its positional forms make at each place (灬 is 火 at the bottom). */
const family = new Map(fullFormFamilies.flatMap(group => [...group.subjects, ...group.forms.filter(form => form.kind === 'character').map(form => form.text)]
  .map(member => /** @type {[string, string]} */ ([`${group.place}\t${member}`, group.id]))))
/** @param {string} a @param {string} b @param {string} place */
const alike = (a, b, place) => named(a) === named(b) || (place !== '' && family.get(`${place}\t${a}`) !== undefined && family.get(`${place}\t${a}`) === family.get(`${place}\t${b}`))

/** Whether `part` is the frame with anything in its open place. @param {Part} frame @param {Part} part @param {string} place @returns {boolean} */
function fits(frame, part, place = '') {
  if (frame === null) return part !== null
  if (!isNode(frame)) return part !== null && !isNode(part) && alike(frame, part, place)
  if (!isNode(part) || part.op !== frame.op || part.parts.length !== frame.parts.length) return false
  return frame.parts.every((child, i) => fits(child, part.parts[i], PLACES[frame.op]?.[i] ?? ''))
}

/** @param {number[]} outer @param {number[]} inner */
const within = (outer, inner) => outer.length <= inner.length && outer.every((step, i) => step === inner[i])

/**
 * What the part at `path` of `tree` may be written as where it stands in the frame of a UCV entry's
 * forms: each choice names the entry, the part it writes (`to`) and the tree it makes. The frame is
 * found around the part, which stands in its open place or at most `SPREAD` steps inside it; an open
 * place that already holds a part the entry's rows name takes the choice there, not inside it. An entry of
 * level 2 holds only where `host`, the character the tree describes, is one it lists.
 * @param {Part} tree @param {number[]} path @param {string | null} [host] @returns {PartChoice[]}
 */
export function partChoices(tree, path, host = null) {
  const part = partAt(tree, path)
  if (part == null) return []
  const from = named(write(part))
  /** @type {PartChoice[]} */
  const found = []
  for (const row of bySide.get(from) ?? []) {
    const only = listed.get(row.entry)
    if (only && !(host && only.has(host))) continue
    const to = row.a === from ? row.b : row.a
    if (found.some(choice => choice.to === to)) continue
    for (let at = path.length - 1; at >= 0; at--) {
      const around = path.slice(0, at), open = [...around, ...row.hole]
      if (!within(open, path) || path.length - open.length > SPREAD) continue
      const filled = open.length < path.length ? named(write(partAt(tree, open) ?? null)) : null
      if (filled !== null && sides.get(row.entry)?.has(filled)) break
      if (!fits(row.tree, partAt(tree, around) ?? null)) continue
      const next = parse(to, { open: true }).tree
      if (next === undefined) break
      found.push({ entry: row.entry, from, to, frame: row.frame, path, tree: replaceAt(tree, path, next) })
      break
    }
  }
  return found
}

/** Every such choice in a tree, at each of its parts. @param {Part} tree @param {string | null} [host] @returns {PartChoice[]} */
export function treePartChoices(tree, host = null) {
  /** @param {Part} part @param {number[]} path @returns {number[][]} */
  const all = (part, path) => [path, ...(isNode(part) ? part.parts.flatMap((child, i) => all(child, [...path, i])) : [])]
  return all(tree, []).flatMap(path => path.length ? partChoices(tree, path, host) : [])
}

/**
 * The characters a tree describes, reading each of its components spelt out as the character that
 * spelling describes: ⿰火⿻木⿴囗丷 is ⿰火柬, which is 煉. A level 2 entry holds only in the characters
 * it lists, so a tree opened down to its strokes still needs its character.
 * @param {Part} tree @param {(sequence: string) => Promise<string[]>} encoded @returns {Promise<string[]>}
 */
export async function describedCharacters(tree, encoded) {
  if (tree === null) return []
  const ask = (/** @type {string} */ text) => encoded(text).catch(() => /** @type {string[]} */ ([]))
  const found = await ask(write(tree))
  if (found.length || !isNode(tree)) return found
  const parts = await Promise.all(tree.parts.map(async part => {
    if (!isNode(part)) return part
    const chars = await describedCharacters(part, encoded)
    return chars.length === 1 ? chars[0] : part
  }))
  return parts.some((part, i) => part !== tree.parts[i]) ? ask(write({ ...tree, parts })) : []
}
