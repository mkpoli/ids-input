// @ts-check
// Decomposition: the characters or the description typed into "Take parts from", each character's
// descriptions as an adapter gives them, and the way the tree of them is stepped through by keys.
import { arity, customAt, customLength, customOrFirst, isCustom, isNode, readingOf, isComponent, isDescription, isSequence, isShuishu, leaves, modifierAt, operatorToken, parse, takesModifier } from './ids.js'
import { emojiPrefix } from '@han-compose/composer/emoji'

import { unicodeProperty } from './unicode.js'
import { unalias } from './aliases.js'
import { strokeChain, strokeChainChar } from './strokes.js'

/**
 * @typedef {{ text: string, regions?: string, sources?: string[], derived?: boolean }} Sequence A description of a character, with the source regions it describes (`GHTJKPV`) and the sources that give it (`babelstone`, `zitools`, `chise`, `project`); `derived` marks a reading computed from other characters rather than a description the source records.
 * @typedef {{ status: 'loading' } | { status: 'failed' } | { status: 'ready', sequences: Sequence[] }} Entry What is known of a character's descriptions.
 * @typedef {{ kind: 'sequence', text: string, tree: import('./ids.js').Part } | { kind: 'char', char: string }} Root
 */

/** How many characters are decomposed at once. */
export const ROOTS = 8
/** How many characters deep a part can be opened, counting the one typed. */
export const DEPTH = 8
/** The most parts a search for characters containing them takes. */
export const SEARCH_PARTS = 8

const SELECTOR = /^[︀-️\u{E0100}-\u{E01EF}]$/u
/** A text of description operators, CJK radicals, strokes and ideographs only. */
const PLAIN = /^[\u2E80-\u2FDF\u2FF0-\u2FFF\u31C0-\u31EF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u{20000}-\u{323AF}]+$/u

/**
 * A description's tokens: an unencoded component written `{n}` (as BabelStone IDS writes them) is
 * one, a variation selector goes with the character before it.
 * @param {string | null | undefined} text
 * @returns {string[]}
 */
export function tokens(text) {
  // Operators, radicals, strokes and ideographs alone: no selector, brace, mark or letter can join
  // two of them, so each code point is a token, however the description reads.
  if (text && PLAIN.test(text)) return [...text]
  // A complete description can use braces and digits as literal graphic operands.
  // Otherwise retain BabelStone's unresolved {n} notation as one token.
  const draft = isSequence(text) ? parse(text, { open: true }) : null
  if (draft && !draft.problem) {
    const reading = readingOf(text)
    // A variant identifier stays on its component, so the tokens are the tree's own.
    if (reading === 'variant') return treeTokens(draft.tree)
    return descriptionTokens(text ?? '', reading !== 'literal')
  }
  const written = text ?? ''
  const complete = isDescription(text)
  /** @type {string[]} */
  const out = []
  let at = 0
  while (at < written.length) {
    const rest = written.slice(at)
    // A custom component is one token wherever it stands, alone in the text too.
    const token = emojiPrefix(rest) || (!complete ? rest.slice(0, customLength(rest)) : '') || [...rest][0]
    at += token.length

    if (SELECTOR.test(token) && out.length) out[out.length - 1] += token
    else out.push(token)
  }
  // A stroke chain that names a character is one token, that character.
  /** @type {string[]} */
  const merged = []
  for (let i = 0; i < out.length; i++) {
    if (out[i] === '#' && out[i + 1] === '(') {
      // The closing bracket may carry the chain's variation selector.
      const end = out.findIndex((token, k) => k > i + 1 && token.startsWith(')'))
      const char = end < 0 ? undefined : strokeChainChar(out.slice(i + 2, end).join(''))
      if (char !== undefined) {
        merged.push(char + out[end].slice(1))
        i = end
        continue
      }
    }
    merged.push(out[i])
  }
  return merged
}

/** A tree's operators and components in reading order, a slot still to fill left out.
 * @param {import('./ids.js').Part} tree @returns {string[]} */
const treeTokens = tree => tree === null ? [] : isNode(tree) ? [operatorToken(tree), ...tree.parts.flatMap(treeTokens)] : [tree]

/** A description's tokens in reading order, each operator's zi.tools modifier left out and an angle kept.
 * @param {string} text @returns {string[]} */
function descriptionTokens(text, customs = true) {
  const chars = [...text]
  /** @type {string[]} */
  const out = []
  let at = 0
  const read = () => {
    const char = chars[at++]
    if (char === undefined) return
    // An emoji sequence is one component, whatever joiners and selectors it holds.
    const emoji = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*])/u.test(char) ? emojiPrefix(chars.slice(at - 1).join('')) : ''
    if (emoji) { out.push(emoji); at += [...emoji].length - 1; return }
    // A stroke chain that names a character stands for it, the chain written in its place.
    if (char === '#' && chars[at] === '(') {
      const chain = strokeChain(chars, at - 1)
      if (chain) {
        at = chain.end
        out.push(SELECTOR.test(chars[at]) ? chain.char + chars[at++] : chain.char)
        return
      }
    }
    const custom = customs ? customAt(chars, at - 1) : null
    if (custom) { at = custom.end; out.push(custom.text); return }
    const n = arity(char)
    if (!n) {
      out.push(SELECTOR.test(chars[at]) ? char + chars[at++] : char)
      return
    }
    const note = takesModifier(char) ? modifierAt(chars, at) : ''
    out.push(operatorToken({ op: char, note }))
    if (note) at += [...note].length + 2
    for (let i = 0; i < n; i++) read()
  }
  read()
  return out
}

/** The number of an unencoded component `{n}`, or null for any other token. @param {string | null | undefined} token */
export const unencoded = token => /^\{(\d+)\}$/.exec(token ?? '')?.[1] ?? null

/** The character a part is looked up by: its variation selector dropped, a custom component whole. @param {string | null | undefined} part */
export const lookupChar = part => customOrFirst(part)

/** Whether a part can be looked up: one encoded component, not ？. @param {unknown} part @returns {part is string} */
export const decomposable = part => typeof part === 'string' && (isCustom(part) || isComponent(lookupChar(part)) && lookupChar(part) !== '？')

/**
 * What is decomposed for the text typed: a description (typed with operators or their ASCII names)
 * as one sequence, else each component character once, in order, at most ROOTS; an ASCII letter
 * or digit only when it is typed alone.
 * @param {string | null | undefined} text
 * @returns {Root[]}
 */
export function roots(text) {
  const written = unalias((text ?? '').trim())
  if (!written) return []
  if (isDescription(written)) return [{ kind: 'sequence', text: written, tree: /** @type {import('./ids.js').Part} */ (parse(written).tree) }]
  const seen = new Set(), typed = tokens(written)
  // An ASCII letter or digit counts only alone: a word names none.
  for (const token of typed) if (decomposable(token) && (typed.length === 1 || !/^[0-9A-Za-z]$/.test(token))) seen.add(token)
  return [...seen].slice(0, ROOTS).map(char => ({ kind: 'char', char }))
}

/**
 * A character's descriptions, once each, in the order given. Each is `{ text, regions, sources, tree }`,
 * the tree null where the sequence cannot be read as a description (one naming an unencoded `{n}`);
 * `derived` marks a reading computed from other characters.
 * @param {Entry | undefined} entry
 * @returns {{ text: string, regions: string, sources: string[], derived: boolean, tree: import('./ids.js').Part }[]}
 */
export function variants(entry) {
  if (!entry || entry.status !== 'ready') return []
  /** @type {Map<string, { regions: string, sources: string[], derived: boolean }>} */
  const listed = new Map()
  for (const { text, regions, sources, derived } of entry.sequences) {
    if (!text) continue
    // The same sequence given twice keeps every region and source given, and is derived if either says so.
    const had = listed.get(text)
    const merged = regions ?? ''
    const given = sources ?? []
    listed.set(text, had === undefined ? { regions: merged, sources: [...given], derived: Boolean(derived) }
      : { regions: [...new Set([...had.regions, ...merged])].join(''), sources: [...new Set([...had.sources, ...given])], derived: had.derived || Boolean(derived) })
  }
  return [...listed].map(([text, { regions, sources, derived }]) => {
    // A single encoded component can describe a distinct character, as in Tangut 𗢨 → 𘢌.
    const read = [...text].length === 1 && isComponent(text) ? parse(text, { open: true }) : parse(text)
    return { text, regions, sources, derived, tree: read.problem ? null : /** @type {import('./ids.js').Part} */ (read.tree) }
  })
}

/** The encoded components an unreadable sequence names, once each, so they can still be opened. @param {string} text */
export const namedParts = text => [...new Set(tokens(text).filter(decomposable))]

const PART = /^[\p{Script=Han}\u{17000}-\u{18AFF}\u{18D00}-\u{18DFF}㇀-㇯]$/u
/**
 * The parts a search for characters containing them is asked for: two or more typed characters as
 * they are, else the components of the one typed (of its first readable description), counted, so
 * 林 asks for 木 twice. Only ideographs, radicals and strokes — Han, Tangut and the proposed
 * Shuishu block — are asked for, at most SEARCH_PARTS; fewer than two ask for nothing (`''`).
 * @param {Root[]} found
 * @param {Record<string, Entry | undefined>} known
 */
export function searchParts(found, known) {
  /** @type {(string | null)[]} */
  let parts
  if (found.length === 1 && found[0].kind === 'sequence') parts = leaves(found[0].tree).map(leaf => leaf.char)
  else if (found.length === 1 && found[0].kind === 'char') {
    const tree = variants(known[lookupChar(found[0].char)]).find(v => v.tree)?.tree
    parts = tree ? leaves(tree).map(leaf => leaf.char) : []
  } else parts = found.map(root => root.kind === 'char' ? root.char : null)
  const asked = parts.filter(part => typeof part === 'string'
    && (unicodeProperty('ideographic', lookupChar(part)) || isShuishu(lookupChar(part)) || PART.test(lookupChar(part).normalize('NFKC')))).map(lookupChar)
  return asked.length >= 2 ? asked.slice(0, SEARCH_PARTS).join('') : ''
}

/**
 * @typedef {{ level: number, open?: boolean, openable?: boolean, swaps?: unknown[] }} TreeRow
 * @typedef {{ focus: number } | { toggle: number } | { swap: number | null }} TreeMove
 */

/**
 * Where a key moves in a tree shown as a list of rows in reading order, from the row `at` (and, with
 * `swap`, from that one of its swaps): ArrowDown and ArrowUp to the next row and the one before, Home
 * and End to the first and last. ArrowRight opens a closed row, else steps through its swaps, then
 * into it when it is open; ArrowLeft steps back through the swaps to the row, then closes an open row
 * or steps out to its parent. Answers `{ focus }` (a row index), `{ toggle }` (the row to open or
 * close), `{ swap }` (a swap's index, null for the row itself), or null for a key the tree leaves alone.
 * @param {TreeRow[]} rows
 * @param {number} at
 * @param {string} key
 * @param {number | null} [swap]
 * @returns {TreeMove | null}
 */
export function treeKey(rows, at, key, swap = null) {
  const row = rows[at]
  if (!row) return null
  const swaps = row.swaps?.length ?? 0
  switch (key) {
    case 'ArrowDown': return { focus: Math.min(at + 1, rows.length - 1) }
    case 'ArrowUp': return { focus: Math.max(at - 1, 0) }
    case 'Home': return { focus: 0 }
    case 'End': return { focus: rows.length - 1 }
    case 'ArrowRight':
      if (row.openable && !row.open) return { toggle: at }
      if ((swap ?? -1) < swaps - 1) return { swap: (swap ?? -1) + 1 }
      if (row.open && (rows[at + 1]?.level ?? 0) > row.level) return { focus: at + 1 }
      return { focus: at }
    case 'ArrowLeft': {
      if (swap !== null) return { swap: swap > 0 ? swap - 1 : null }
      if (row.openable && row.open) return { toggle: at }
      for (let k = at - 1; k >= 0; k--) if (rows[k].level < row.level) return { focus: k }
      return { focus: at }
    }
    default: return null
  }
}
