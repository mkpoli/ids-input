// @ts-check
// Characters found by what their descriptions hold, over a table of descriptions (BabelStone IDS).
//
// A query is one or more terms, apart by spaces, and a character is found when every term matches
// it. A term starting with an operator (or its ASCII name) is a structure: it matches wherever its
// shape stands in the character's description, at any depth, components opened into their own
// descriptions as needed, so ⿱木⿰木木 finds 森 (⿱木林, 林 being ⿰木木). An empty slot (⬚, or a pasted ＋) or ？ in it
// matches any part, a component or a whole subtree. Any other term is a run of components the
// character must hold, counted (木木 finds 林 and 森, not 本), at any depth. Components match across
// their radical and positional forms (⺡, 氵 and 水 are one), from a table of forms, and ⿻ matches its
// parts in either order.
//
// Hits are ranked by how close they are: a match of the whole description first, then by how deep
// the match lies, how many components had to be opened to reach it, and how much else the character
// holds, and among equals the common ideographs first. Each hit carries the description it matched in, opened where the match needed it, and the
// spans of it the terms matched, for highlighting.
import { EMPTY_MARKS, UNKNOWN, tokenArity, entryDescription, isComponent, isDescription, isEncodedDescription, isNode, isSequence, leaves, nextEmpty, operatorToken, parse, partAt, replaceAt, sameOperator, splitDescription, write } from './ids.js'

import { assimilationEquivalents } from '@han-compose/composer/assimilation-forms'
import { unalias } from './aliases.js'
import { lookupChar, tokens, unencoded } from './decompose.js'
import { createStructuralSearch } from './structural-search.js'
import { reassociateTrees } from './reassociate.js'
import { normalizeSubtractionText } from './subtraction.js'
import { searchShape, SHAPE_COMPONENTS } from './search-shapes.js'
import { crossPairs, elementsOf, isSingleStrokePart, leafTokensOf, leavesOf, recombinableChars, recombinations, wholeSplit } from './recombine.js'

/**
 * @typedef {string | { op: string, parts: Tree[], from?: string }} Tree A component, or a node; `from` names the component a node was opened from.
 * @typedef {string | import('./search-shapes.js').Shape} QueryLeaf
 * @typedef {null | QueryLeaf | { op: string, parts: Pattern[] }} Pattern A query's structure; null matches any part.
 * @typedef {{ kind: 'structure', text: string, tree: Pattern, leaves: QueryLeaf[] } | { kind: 'components', text: string, leaves: QueryLeaf[] }} Term
 * @typedef {{ char: string, sequence: string, spans: [number, number][], score: number }} Hit
 */

/** The common ideographs (U+4E00–9FFF) first, then Extension A, then the rest: a rarer character ranks as if a little farther. @param {string} char */
const tier = char => { const cp = /** @type {number} */ (char.codePointAt(0)); return cp >= 0x4E00 && cp <= 0x9FFF ? 0 : cp >= 0x3400 && cp <= 0x4DBF ? 1 : 2 }

/** How many components deep a match may open. */
export const OPEN_DEPTH = 6
/** The most terms a query takes. */
export const TERMS = 8
/** What a whole-description match takes off a hit's score, what each written shape matched only
 * through a lookalike adds, and what each folded equivalent adds: exact matches first, then
 * written shapes, then literal matches before folded equivalents. */
const EXACT = 1_000_000_000, LOOKALIKE = 1_000_000, FOLD_PENALTY = 10_000

/** Whether `data` matches `leaf` directly as typed, without form folding.
 * @param {QueryLeaf} leaf @param {string} data */
const literalMatch = (leaf, data) => typeof leaf === 'string' ? data === leaf : leaf.anyOf.includes(data)

/** zi.tools' two wildcard expressions for looking up components.
 * @param {string} text @returns {{ kind: 'parts' | 'containing', char: string } | null} */
export function componentQuery(text) {
  const special = tokens(unalias((text ?? '').trim()))
  if (special.length !== 3 || special[0] !== '㇯') return null
  const [, left, right] = special
  const wildcard = (/** @type {string} */ part) => part === UNKNOWN || EMPTY_MARKS.includes(part)
  if (wildcard(left) && !wildcard(right) && isComponent(right)) return { kind: 'containing', char: right }
  if (wildcard(right) && !wildcard(left) && isComponent(left)) return { kind: 'parts', char: left }
  return null
}

/**
 * The descriptions similar to `text`: its operator with one operand replaced by ？ and the other
 * operands kept, one description for each operand. A description with no operator has no similar
 * structure; nested operands stay whole, since a similar character shares the top-level shape.
 * @param {string | null | undefined} text @returns {string[]} */
export function similarStructures(text) {
  const parsed = parse(text, { open: true })
  if (parsed.problem || !isNode(parsed.tree) || parsed.tree.parts.length < 2 || nextEmpty(parsed.tree) !== null) return []
  const tree = parsed.tree
  return tree.parts.map((_, index) => tree.op
    + tree.parts.map((part, i) => i === index ? UNKNOWN : write(part)).join(''))
}

/**
 * The terms an unknown-structure pattern asks for: its top-level operands, or the components of
 * a run such as 木口. The operator joining a structure is not part of what a character must
 * hold, so `⿰木口` and `木口` each ask for 木 and 口 anywhere in a character. A–Z variables
 * belong to whole-character structural search, not here.
 * @param {string} text
 * @returns {{ terms: string[], elements: (string | import('./ids.js').Node)[], problem?: undefined } | { terms?: undefined, elements?: undefined, problem: 'empty' | 'pattern' }}
 */
export function unknownStructureTerms(text) {
  const body = (text ?? '').replace(/\s/gu, '').replace(/[⬚＋]/gu, UNKNOWN)
  if (!body) return { problem: 'empty' }
  const parsed = parse(body)
  if (parsed.problem) {
    // One component, read as the editor reads it: a Hangul jamo run stays one syllable and a
    // variation selector stays with its character.
    const single = parse(body, { open: true })
    if (!single.problem && typeof single.tree === 'string') {
      if (/^[A-Z]$/.test(single.tree)) return { problem: 'pattern' }
      return single.tree === UNKNOWN ? { problem: 'empty' } : { terms: [single.tree], elements: [single.tree] }
    }
    // A run of components, as the parts search takes it; a draft with a missing operand or an
    // operator among the parts is not one.
    const run = tokens(body)
    if (!run.length || run.some(token => tokenArity(token) || !isComponent(token))) return { problem: 'pattern' }
    if (run.some(token => /^[A-Z]$/.test(token))) return { problem: 'pattern' }
    const elements = run.filter(token => token !== UNKNOWN)
    return elements.length ? { terms: [body], elements } : { problem: 'empty' }
  }
  const tree = parsed.tree
  if (tree === null) return { problem: 'pattern' }
  const parts = isNode(tree) ? tree.parts : [tree]
  if (parts.some(part => part === null || part === undefined)) return { problem: 'pattern' }
  // With the structure gone, a variable would silently read as a Latin letter.
  if (parts.some(part => leaves(part).some(leaf => leaf.char === null || /^[A-Z]$/.test(leaf.char)))) return { problem: 'pattern' }
  /** @type {string[]} */
  const terms = []
  /** @type {(string | import('./ids.js').Node)[]} */
  const elements = []
  let run = ''
  for (const part of parts) {
    if (typeof part === 'string') {
      if (part === UNKNOWN) continue
      run += part
      // A run of components is one term; each component is one element to mark.
      for (const token of tokens(part)) elements.push(token)
    } else if (part) {
      terms.push(write(part))
      elements.push(part)
    }
  }
  if (run) terms.unshift(run)
  return terms.length ? { terms, elements } : { problem: 'empty' }
}

/** A description's tokens as a tree; a token short of its operands reads as ？. @param {string[]} list @param {{ at: number }} cursor @returns {Tree} */
function readTree(list, cursor) {
  const token = sameOperator(list[cursor.at++] ?? UNKNOWN)
  const n = tokenArity(token)
  return n ? { op: token, parts: Array.from({ length: n }, () => readTree(list, cursor)) } : token
}

/**
 * A query read into its terms, or a problem: `empty` (nothing to find), `extra` (a structure with more
 * than its operators take) or `terms` (more than TERMS).
 * @param {string} text
 * @param {{ literal?: boolean }} [options]
 * @returns {{ terms: Term[], problem?: 'empty' | 'extra' | 'terms' }}
 */
export function parseQuery(text, { literal = false } = {}) {
  const written = (text ?? '').split(/[\s　]+/).map(t => unalias(t)).filter(Boolean)
  /** @type {Term[]} */
  const terms = []
  for (const term of written) {
    // A zi.tools entry searches for the description it carries.
    const shape = entryDescription(term)
    // Compose Hangul only: whole-term NFC would also change compatibility ideographs.
    const matching = shape.replace(/\p{Script=Hangul}+/gu, run => run.normalize('NFC'))
    // Loose marks annotate a description; they are not parts of the shape to find.
    const source = isSequence(matching) ? splitDescription(matching).base : matching
    // A voicing mark after the last kana is among the loose marks, and still keeps that kana literal.
    const after = matching.startsWith(source) ? matching.slice(source.length) : ''
    const typed = tokens(source), list = literal ? typed : typed.map((token, i) => searchShape(token, typed[i + 1] ?? after))
    if (isSequence(shape)) {
      const cursor = { at: 0 }
      /** @returns {Pattern} */
      const read = () => {
        const token = list[cursor.at++] ?? UNKNOWN
        if (typeof token !== 'string') return token
        const n = tokenArity(token)
        return n ? { op: sameOperator(token), parts: Array.from({ length: n }, read) }
          : EMPTY_MARKS.includes(token) || token === UNKNOWN ? null : token
      }
      const tree = read()
      if (cursor.at < list.length) return { terms, problem: 'extra' }
      /** @type {QueryLeaf[]} */
      const leaves = []
      /** @param {Pattern} p */
      const collect = p => { if (p === null) return; if (typeof p === 'string' || 'anyOf' in p) leaves.push(p); else p.parts.forEach(collect) }
      collect(tree)
      terms.push({ kind: 'structure', text: term, tree, leaves })
    } else {
      // A following kana voicing mark keeps the preceding kana literal without asking for
      // another component. A mark typed alone remains searchable.
      const components = list.filter((token, i) => !(typeof token === 'string'
        && /^[゙゚゛゜]$/u.test(token) && i > 0
        && /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(typed[i - 1])))
      const leaves = components.filter(t => typeof t !== 'string' || ((isComponent([...t][0]) || SHAPE_COMPONENTS.has([...t][0])) && t !== UNKNOWN && !EMPTY_MARKS.includes(t)))
      if (leaves.length) terms.push({ kind: 'components', text: term, leaves })
    }
  }
  if (!terms.length) return { terms, problem: 'empty' }
  if (terms.length > TERMS) return { terms, problem: 'terms' }
  return { terms }
}

/**
 * The forms table (`data/component-forms.tsv`: form TAB char TAB source TAB detail) as a map from
 * every form to the one it is folded to, so all forms of a component fold alike.
 * @param {string} text
 * @returns {Map<string, string>}
 */
export function readForms(text) {
  /** @type {Map<string, string>} */
  const parent = new Map()
  /** @param {string} x @returns {string} */
  const root = x => { let r = x; while (parent.has(r) && parent.get(r) !== r) r = /** @type {string} */ (parent.get(r)); return r }
  for (const line of (text ?? '').split('\n')) {
    if (!line || line.startsWith('#') || line.startsWith('form\t')) continue
    const [form, char] = line.split('\t')
    if (!form || !char) continue
    const a = root(form), b = root(char)
    // The encoded ideograph (the larger code point's side is a radical form) stands for its class.
    if (a !== b) { if (/** @type {number} */ (a.codePointAt(0)) < 0x3400 && /** @type {number} */ (b.codePointAt(0)) >= 0x3400) parent.set(a, b); else parent.set(b, a) }
  }
  /** @type {Map<string, string>} */
  const folded = new Map()
  for (const x of parent.keys()) folded.set(x, root(x))
  return folded
}

/**
 * Assign each request one compatible resource without exceeding its count. With partial=true,
 * return a maximum matching and mark unmatched requests -1 (for ranking and highlighting).
 * @param {number[][]} needs @param {(id: number) => number} capacity @param {boolean} [partial]
 * @returns {number[] | null}
 */
function allocate(needs, capacity, partial = false) {
  /** @type {Map<number, number[]>} */
  const owners = new Map()
  const assigned = needs.map(() => -1)
  /** @param {number} request @param {Set<number>} seen @returns {boolean} */
  const place = (request, seen) => {
    for (const id of needs[request]) {
      if (seen.has(id) || capacity(id) <= 0) continue
      seen.add(id)
      const held = owners.get(id) ?? []
      if (held.length < capacity(id)) { held.push(request); owners.set(id, held); assigned[request] = id; return true }
      for (let i = 0; i < held.length; i++) if (place(held[i], seen)) { held[i] = request; assigned[request] = id; return true }
    }
    return false
  }
  for (let i = 0; i < needs.length; i++) if (!place(i, new Set()) && !partial) return null
  return assigned
}

/** Structural equality accepts encoded equivalents and explicitly positional forms.
 * Broad radical variants can change orientation or multiplicity (𡿨/巜/巛, 丿/乀).
 * @param {string} text @returns {Map<string, string>} */
export function readStructuralForms(text) {
  return readForms(text.split(/\r?\n/).filter(line => {
    const [, , source, detail = ''] = line.split('\t')
    return source === 'unicode-ucd' && detail === 'EquivalentUnifiedIdeograph'
      || /^radical-variant (left|right|top|bottom)$/.test(detail)
  }).join('\n'))
}

/** A turn of the event loop, so whatever else waits on this thread runs. A message channel's turn
 * is not held back as a timer's is. @returns {Promise<void>} */
export const turn = () => new Promise(resolve => {
  if (typeof MessageChannel === 'undefined') { setTimeout(resolve); return }
  const channel = new MessageChannel()
  channel.port1.onmessage = () => { channel.port1.close(); resolve() }
  channel.port2.postMessage(0)
})

/**
 * A search over `table` (char → its descriptions, region tags dropped) folding components by `forms`
 * (from `readForms`). The index of what each character holds is built on the first query.
 * @param {Map<string, string[]>} table
 * @param {{ forms?: Map<string, string>, structuralForms?: Map<string, string> }} [options]
 */
export function createSearch(table, { forms = new Map(), structuralForms = new Map() } = {}) {
  /** @param {string} c */
  const fold = c => forms.get(c) ?? forms.get([...c][0]) ?? c
  /** @param {QueryLeaf} leaf */
  const choices = leaf => typeof leaf !== 'string' && leaf.literal ? [fold(leaf.shape)] : [...new Set((typeof leaf === 'string' ? [leaf, ...assimilationEquivalents(leaf)] : [leaf.shape, ...leaf.anyOf, ...assimilationEquivalents(leaf.shape)]).map(fold))]
  /** @type {Map<string, Tree[]>} */
  const trees = new Map()
  /** @param {string} char @returns {Tree[]} */
  const treesOf = char => {
    let found = trees.get(char)
    if (!found) {
      found = (table.get(char) ?? []).filter(isSequence).map(text => readTree(tokens(text), { at: 0 }))
      trees.set(char, found)
    }
    return found
  }
  /** A query term with each subtraction its descriptions resolve rewritten; a term that resolves
   * nothing is left as typed, so a draft keeps its empty slots.
   * @param {string} text @returns {string} */
  const normalizeTerm = text => normalizeSubtractionText(unalias(text), char => table.get(lookupChar(char)) ?? [])

  // What each character holds at any depth, folded and counted; of several descriptions, the most
  // any one names of each component. Operators are held too, under their own characters. Kept
  // compact: each key a number, each character's holdings a sorted run of [key, count] pairs, and
  // each key's holders a run of character numbers.
  /** @type {Map<string, number>} */
  const keyOf = new Map()
  /** @param {string} k */
  const key = k => { let id = keyOf.get(k); if (id === undefined) { id = keyOf.size; keyOf.set(k, id) } return id }
  /** @type {Map<string, Int32Array>} */
  const held = new Map()
  const EMPTY_HELD = new Int32Array(0)
  /** @type {{ chars: string[], of: Map<number, Int32Array> } | null} */
  let holders = null
  // A character whose holdings were cut short by a cycle (水 is ⿰㇇𰛅 and 𰛅 is ㇯水㇇) is worked out
  // again when next asked, never kept half done.
  /** @type {Set<string>} */
  const cut = new Set()
  /**
   * What one description holds, counted: its components and operators, and what its components
   * hold in turn. The operands of ㇯ do not stand in the character, so only ㇯ itself is counted,
   * and a character never holds itself.
   * @param {Tree} tree @param {string} char @param {Set<string>} path @returns {Map<number, number>}
   */
  function holdingsIn(tree, char, path) {
    /** @type {Map<number, number>} */
    const here = new Map()
    /** @param {number} k @param {number} n */
    const add = (k, n) => here.set(k, (here.get(k) ?? 0) + n)
    /** @param {Tree} t */
    const walk = t => {
      if (typeof t !== 'string') { add(key(t.op), 1); if (t.op !== '㇯') t.parts.forEach(walk); return }
      if (t === UNKNOWN || unencoded(t) !== null || t === char) return
      add(key(fold(t)), 1)
      const inner = holdingsOf(t, path)
      for (let i = 0; i < inner.length; i += 2) add(inner[i], inner[i + 1])
    }
    walk(tree)
    here.delete(key(fold(char)))
    return here
  }
  /** @param {string} char @param {Set<string>} path @returns {Int32Array} */
  function holdingsOf(char, path) {
    const known = held.get(char)
    if (known) return known
    if (path.has(char) || path.size > 12) { for (const c of path) cut.add(c); return EMPTY_HELD }
    path.add(char)
    /** @type {Map<number, number>} */
    const most = new Map()
    for (const tree of treesOf(char)) for (const [k, n] of holdingsIn(tree, char, path)) if (n > (most.get(k) ?? 0)) most.set(k, n)
    path.delete(char)
    const ks = [...most.keys()].sort((x, y) => x - y), out = new Int32Array(ks.length * 2)
    ks.forEach((k, i) => { out[2 * i] = k; out[2 * i + 1] = /** @type {number} */ (most.get(k)) })
    // Asked for itself (nothing above it on the path), a character's holdings are whole.
    if (cut.has(char) && path.size) cut.delete(char)
    else { cut.delete(char); held.set(char, out) }
    return out
  }
  /** How many of key `k` a character's holdings hold. @param {Int32Array} run @param {number} k */
  const countIn = (run, k) => {
    let lo = 0, hi = run.length / 2 - 1
    while (lo <= hi) { const mid = (lo + hi) >> 1, at = run[2 * mid]; if (at === k) return run[2 * mid + 1]; if (at < k) lo = mid + 1; else hi = mid - 1 }
    return 0
  }
  function index() {
    if (holders) return holders
    const chars = [...table.keys()]
    /** @type {Map<number, number>} */
    const sizes = new Map()
    for (const char of chars) { const run = holdingsOf(char, new Set()); for (let i = 0; i < run.length; i += 2) sizes.set(run[i], (sizes.get(run[i]) ?? 0) + 1) }
    /** @type {Map<number, Int32Array>} */
    const of = new Map()
    /** @type {Map<number, number>} */
    const fill = new Map()
    for (const [k, n] of sizes) { of.set(k, new Int32Array(n)); fill.set(k, 0) }
    chars.forEach((char, c) => {
      const run = /** @type {Int32Array} */ (held.get(char))
      for (let i = 0; i < run.length; i += 2) { const k = run[i], at = /** @type {number} */ (fill.get(k)); /** @type {Int32Array} */ (of.get(k))[at] = c; fill.set(k, at + 1) }
    })
    trees.clear()
    holders = { chars, of }
    return holders
  }

  /**
   * The index built in slices of about `slice` milliseconds with a turn of the event loop between
   * them, for a thread with other callers to answer. It reads the characters in the order `index`
   * does, so the index is the same one.
   * @param {{ slice?: number, pause?: () => Promise<void> }} [options]
   */
  async function prepare({ slice = 40, pause = turn } = {}) {
    let since = performance.now()
    for (const char of table.keys()) {
      if (holders) return
      holdingsOf(char, new Set())
      if (performance.now() - since >= slice) { await pause(); since = performance.now() }
    }
    index()
  }

  /**
   * Keep nested alternate descriptions mutually exclusive. States count fulfilled query groups,
   * not distributions of Han components: all six イ alternatives are interchangeable when the
   * query only repeats イ. Counts are capped by demand; dominated partial matches are discarded.
   * @param {number[][]} needs
   */
  function consistentRun(needs) {
    /** @type {number[][]} */
    const groups = []
    /** @type {number[]} */
    const limits = []
    const byGroup = new Map()
    for (const choices of needs) {
      const sorted = choices.slice().sort((a, b) => a - b), name = sorted.join(',')
      let i = byGroup.get(name)
      if (i === undefined) { i = groups.length; byGroup.set(name, i); groups.push(sorted); limits.push(0) }
      limits[i]++
    }
    const ids = new Set(needs.flat()), zero = groups.map(() => 0)
    /** @typedef {{ states: number[][], cut: boolean }} Matches */
    /** @type {Map<string, number[][]>} */
    const cache = new Map()
    /** @param {number[]} state */
    const full = state => state.every((n, i) => n === limits[i])
    /** @param {number[][]} into @param {number[]} state */
    const keep = (into, state) => {
      if (into.some(other => state.every((n, i) => other[i] >= n))) return
      for (let i = into.length - 1; i >= 0; i--) if (into[i].every((n, j) => state[j] >= n)) into.splice(i, 1)
      into.push(state)
    }
    /** @param {number[][]} left @param {number[][]} right */
    const add = (left, right) => {
      /** @type {number[][]} */
      const out = []
      for (const a of left) for (const b of right) {
        const state = a.map((n, i) => Math.min(limits[i], n + b[i]))
        if (full(state)) return [state]
        keep(out, state)
      }
      return out
    }
    /** @param {number | undefined} id @param {Set<number>} blocked */
    const direct = (id, blocked) => {
      if (id === undefined || blocked.has(id)) return [zero]
      const matching = groups.flatMap((choices, i) => choices.includes(id) ? [zero.map((_, j) => i === j ? 1 : 0)] : [])
      return matching.length ? matching : [zero]
    }
    /** @param {string} char @param {Set<string>} path @param {Set<number>} blocked @returns {Matches} */
    const describe = (char, path, blocked) => {
      if (path.has(char) || path.size > 12) return { states: [zero], cut: true }
      // As in holdingsIn, a component's expansion never supplies another copy of itself.
      const own = keyOf.get(fold(char)), without = new Set(blocked)
      if (own !== undefined && ids.has(own)) without.add(own)
      const cacheKey = char + ':' + [...without].sort((a, b) => a - b).join(',')
      const known = cache.get(cacheKey)
      if (known) return { states: known, cut: false }
      const maximum = held.get(char) ?? EMPTY_HELD
      if (![...ids].some(id => !without.has(id) && countIn(maximum, id))) return { states: [zero], cut: false }
      const inner = new Set([...path, char])
      /** @type {number[][]} */
      const states = []
      let cut = false
      for (const tree of treesOf(char)) {
        const result = walk(tree, char, inner, without)
        cut ||= result.cut
        for (const state of result.states) keep(states, state)
      }
      const out = states.length ? states : [zero]
      if (!cut) cache.set(cacheKey, out)
      return { states: out, cut }
    }
    /** @param {Tree} tree @param {string} char @param {Set<string>} path @param {Set<number>} blocked @returns {Matches} */
    const walk = (tree, char, path, blocked) => {
      if (typeof tree === 'string') {
        if (tree === char || tree === UNKNOWN || unencoded(tree) !== null) return { states: [zero], cut: false }
        const inner = describe(tree, path, blocked)
        return { states: add(direct(keyOf.get(fold(tree)), blocked), inner.states), cut: inner.cut }
      }
      if (tree.op === '㇯') return { states: [zero], cut: false }
      let states = [zero], cut = false
      for (const part of tree.parts) {
        const inner = walk(part, char, path, blocked)
        states = add(states, inner.states)
        cut ||= inner.cut
      }
      return { states, cut }
    }
    // Cheap necessary bounds count the most resources available in one compatible expansion.
    // Per-key maxima alone incorrectly add resources from mutually exclusive descriptions.
    const bounds = [[...ids], ...groups].map((wanted, i) => {
      const target = new Set(wanted), demand = i === 0 ? needs.length : limits[i - 1]
      /** @type {Map<string, number>} */
      const memo = new Map()
      /** @param {Tree} tree @param {string} char @param {Set<string>} path @param {Set<number>} blocked @returns {{ count: number, cut: boolean }} */
      const maximum = (tree, char, path, blocked) => {
        if (typeof tree !== 'string') {
          if (tree.op === '㇯') return { count: 0, cut: false }
          let count = 0, cut = false
          for (const part of tree.parts) {
            const result = maximum(part, char, path, blocked)
            count += result.count; cut ||= result.cut
          }
          return { count: Math.min(demand, count), cut }
        }
        if (tree === char || tree === UNKNOWN || unencoded(tree) !== null) return { count: 0, cut: false }
        const id = keyOf.get(fold(tree)), direct = id !== undefined && target.has(id) && !blocked.has(id) ? 1 : 0
        if (path.has(tree) || path.size > 12) return { count: direct, cut: true }
        const without = new Set(blocked)
        if (id !== undefined && target.has(id)) without.add(id)
        const name = tree + ':' + [...without].sort((a, b) => a - b).join(',')
        const known = memo.get(name)
        if (known !== undefined) return { count: Math.min(demand, direct + known), cut: false }
        let count = 0, cut = false
        const inner = new Set([...path, tree])
        for (const description of treesOf(tree)) {
          const result = maximum(description, tree, inner, without)
          count = Math.max(count, result.count); cut ||= result.cut
        }
        if (!cut) memo.set(name, count)
        return { count: Math.min(demand, direct + count), cut }
      }
      return { maximum, demand }
    })
    // A complete greedy assignment is a valid witness. Incomplete assignments still use the
    // exact frontier below, so traversal order can never remove a legitimate result.
    /** @param {Tree} tree @param {string} char @param {Set<string>} path @param {Set<number>} blocked @param {number[]} state @returns {number[]} */
    const witness = (tree, char, path, blocked, state) => {
      if (full(state)) return state
      if (typeof tree !== 'string') {
        if (tree.op === '㇯') return state
        for (const part of tree.parts) state = witness(part, char, path, blocked, state)
        return state
      }
      if (tree === char || tree === UNKNOWN || unencoded(tree) !== null) return state
      const id = keyOf.get(fold(tree))
      let next = state.slice()
      if (id !== undefined && !blocked.has(id)) {
        const available = groups.map((_, i) => i).filter(i => next[i] < limits[i] && groups[i].includes(id))
        available.sort((a, b) => groups[a].length - groups[b].length)
        if (available.length) next[available[0]]++
      }
      if (full(next) || path.has(tree) || path.size > 12) return next
      const without = new Set(blocked)
      if (id !== undefined && ids.has(id)) without.add(id)
      const maximum = held.get(tree) ?? EMPTY_HELD
      if (![...ids].some(k => !without.has(k) && countIn(maximum, k))) return next
      const inner = new Set([...path, tree]), start = next
      let score = next.reduce((a, b) => a + b, 0)
      for (const description of treesOf(tree)) {
        const trial = witness(description, tree, inner, without, start)
        if (full(trial)) return trial
        const got = trial.reduce((a, b) => a + b, 0)
        if (got > score) { next = trial; score = got }
      }
      return next
    }
    /** @param {Tree} tree @param {string} char */
    return (tree, char) => {
      const own = keyOf.get(fold(char)), blocked = new Set(own !== undefined && ids.has(own) ? [own] : [])
      const path = new Set([char])
      if (bounds.some(({ maximum, demand }) => maximum(tree, char, path, blocked).count < demand)) return false
      if (full(witness(tree, char, path, blocked, zero))) return true
      return walk(tree, char, path, blocked).states.some(full)
    }
  }

  /**
   * `pattern` matched against `data`: the data subtree, components opened where the pattern needed
   * them, or null. `opened` counts the components opened and `folded` the leaves matched through
   * form folding rather than literally as typed.
   * @param {Pattern} pattern @param {Tree} data @param {number} depth @param {{ opened: number, folded: number }} cost
   * @returns {Tree | null}
   */
  function match(pattern, data, depth, cost) {
    if (pattern === null) return data
    if (typeof pattern === 'string' || 'anyOf' in pattern) {
      if (typeof data !== 'string') return null
      if (literalMatch(pattern, data)) return data
      if (choices(pattern).includes(fold(data))) { cost.folded++; return data }
      return null
    }
    if (typeof data !== 'string') {
      if (data.op !== pattern.op || data.parts.length !== pattern.parts.length) return null
      // ⿻ lays its parts over each other, so either order is the same shape.
      if (pattern.op === '⿻') {
        const swapped = { op: pattern.op, parts: [pattern.parts[1], pattern.parts[0]] }
        const trial = { opened: cost.opened, folded: cost.folded }
        const straight = matchParts(pattern, data, depth, trial)
        if (straight !== null && trial.folded === cost.folded) { cost.opened = trial.opened; return straight }
        const flipped = { opened: cost.opened, folded: cost.folded }
        const swappedHit = matchParts(swapped, data, depth, flipped)
        if (swappedHit !== null && (straight === null || flipped.folded < trial.folded)) {
          cost.opened = flipped.opened; cost.folded = flipped.folded; return swappedHit
        }
        if (straight !== null) { cost.opened = trial.opened; cost.folded = trial.folded; return straight }
        return null
      }
      return matchParts(pattern, data, depth, cost)
    }
    // A component standing where the pattern has structure: opened into its descriptions.
    if (depth >= OPEN_DEPTH) return null
    /** @type {{ tree: Tree, opened: number, folded: number } | null} */
    let best = null
    for (const tree of treesOf(data)) {
      const trial = { opened: cost.opened + 1, folded: cost.folded }
      const got = match(pattern, tree, depth + 1, trial)
      if (got !== null && (!best || trial.folded < best.folded || (trial.folded === best.folded && trial.opened < best.opened))) {
        best = { tree: typeof got === 'string' ? got : { ...got, from: data }, opened: trial.opened, folded: trial.folded }
        if (best.folded === cost.folded) break
      }
    }
    if (!best) return null
    cost.opened = best.opened
    cost.folded = best.folded
    return best.tree
  }

  /**
   * A node's parts matched in order.
   * @param {{ op: string, parts: Pattern[] }} pattern @param {{ op: string, parts: Tree[], from?: string }} data @param {number} depth @param {{ opened: number, folded: number }} cost
   * @returns {Tree | null}
   */
  function matchParts(pattern, data, depth, cost) {
    /** @type {Tree[]} */
    const parts = []
    for (let i = 0; i < data.parts.length; i++) {
      const got = match(pattern.parts[i], data.parts[i], depth, cost)
      if (got === null) return null
      parts.push(got)
    }
    return parts.some((p, i) => p !== data.parts[i]) ? { ...data, parts } : data
  }

  /** Whether `a` ranks closer than `b`: literal matches first, then fewer openings and shallower depth.
   * @param {{ depth: number, opened: number, folded: number }} a
   * @param {{ depth: number, opened: number, folded: number }} b */
  const closerFind = (a, b) => a.folded !== b.folded
    ? a.folded < b.folded
    : a.depth * 4 + a.opened * 2 < b.depth * 4 + b.opened * 2

  /** Whether `data` writes `pattern` as typed: a kana may stand for its lookalike components, but
   * no component may stand in through the forms table.
   * @param {Pattern} pattern @param {Tree} data @returns {boolean} */
  function literally(pattern, data) {
    if (pattern === null) return false
    if (typeof pattern === 'string' || 'anyOf' in pattern) {
      if (typeof data !== 'string') return false
      return typeof pattern === 'string' ? data === pattern : data === pattern.shape || pattern.anyOf.includes(data)
    }
    if (typeof data === 'string' || data.op !== pattern.op || data.parts.length !== pattern.parts.length) return false
    const parts = data.parts
    /** @param {Pattern[]} patternParts @returns {boolean} */
    const same = patternParts => patternParts.every((part, i) => literally(part, /** @type {Tree} */ (parts[i])))
    return same(pattern.parts) || pattern.op === '⿻' && same([pattern.parts[1], pattern.parts[0]])
  }

  /**
   * The closest place `pattern` stands in `data`: the whole of it rebuilt with the match (and every
   * component opened on the way to it), the path to the match, and its cost.
   * @param {Pattern} pattern @param {Tree} data @param {number} depth
   * @returns {{ tree: Tree, path: number[], depth: number, opened: number, folded: number } | null}
   */
  function find(pattern, data, depth) {
    const cost = { opened: 0, folded: 0 }
    const here = match(pattern, data, depth, cost)
    /** @type {{ tree: Tree, path: number[], depth: number, opened: number, folded: number } | null} */
    let best = here === null ? null : { tree: here, path: [], depth: 0, opened: cost.opened, folded: cost.folded }
    if (best && best.opened === 0 && best.folded === 0) return best
    if (typeof data === 'string') {
      if (depth >= OPEN_DEPTH || data === UNKNOWN || unencoded(data) !== null) return best
      // Inside a component: prefer a description that matches literally over one that folds.
      for (const tree of treesOf(data)) {
        const inner = find(pattern, tree, depth + 1)
        if (!inner) continue
        const next = { tree: typeof inner.tree === 'string' ? inner.tree : { ...inner.tree, from: data }, path: inner.path, depth: inner.depth, opened: inner.opened + 1, folded: inner.folded }
        if (!best || closerFind(next, best)) best = next
        if (best.folded === 0) break
      }
      return best
    }
    const node = data
    // What ㇯ takes away, and what it takes it from, do not stand in the character.
    if (node.op === '㇯') return best
    node.parts.forEach((part, i) => {
      const inner = find(pattern, part, depth)
      if (!inner) return
      const candidate = { depth: inner.depth + 1, opened: inner.opened, folded: inner.folded }
      if (best && !closerFind(candidate, best)) return
      const parts = node.parts.slice()
      parts[i] = inner.tree
      best = { tree: { ...node, parts }, path: [i, ...inner.path], depth: inner.depth + 1, opened: inner.opened, folded: inner.folded }
    })
    return best
  }

  /** A parsed element as a query pattern: ？ stands for any part. @param {import('./ids.js').Part} part @returns {Pattern} */
  function toPattern(part) {
    if (typeof part === 'string') return part === UNKNOWN ? null : part
    if (part === null) return null
    return { op: sameOperator(operatorToken(part)), parts: part.parts.map(toPattern) }
  }

  /**
   * The first place a component stands in `data`, opening encoded components to reach it: the
   * data rebuilt with those openings, the path to the component, and how many were opened.
   * @param {string} char @param {Tree} data @param {number} depth
   * @returns {{ tree: Tree, path: number[], opened: number, folded: number } | null}
   */
  function placeLeaf(char, data, depth) {
    if (typeof data === 'string') {
      if (fold(data) === fold(char)) return { tree: data, path: [], opened: 0, folded: data === char ? 0 : 1 }
      if (depth >= OPEN_DEPTH || data === UNKNOWN || unencoded(data) !== null) return null
      /** @type {{ tree: Tree, path: number[], opened: number, folded: number } | null} */
      let best = null
      for (const tree of treesOf(data)) {
        const inner = placeLeaf(char, tree, depth + 1)
        if (!inner) continue
        const next = { tree: typeof inner.tree === 'string' ? inner.tree : { ...inner.tree, from: data }, path: inner.path, opened: inner.opened + 1, folded: inner.folded }
        if (!best || next.folded < best.folded || (next.folded === best.folded && next.opened < best.opened)) best = next
        if (best.folded === 0) break
      }
      return best
    }
    // A subtraction's operands do not necessarily survive in the resulting character.
    if (data.op === '㇯') return null
    /** @type {{ tree: Tree, path: number[], opened: number, folded: number } | null} */
    let best = null
    data.parts.forEach((part, i) => {
      const inner = placeLeaf(char, part, depth)
      if (!inner || (best && (inner.folded > best.folded || (inner.folded === best.folded && best.opened <= inner.opened)))) return
      const parts = data.parts.slice()
      parts[i] = inner.tree
      best = { tree: { ...data, parts }, path: [i, ...inner.path], opened: inner.opened, folded: inner.folded }
    })
    return best
  }

  /**
   * A hit's description opened enough to show each element, with the spans to mark. The plain
   * description search counts a component inside an unopened component but cannot mark it there;
   * unknown-structure hits open the way to it, so every element can be seen.
   * @param {Hit} hit @param {(string | import('./ids.js').Node)[]} elements
   * @returns {Hit}
   */
  function showElements(hit, elements) {
    const keys = elements.map(elementKey)
    const repeated = new Set(keys.filter((key, at) => keys.indexOf(key) !== at))
    const ordered = [...elements].sort((a, b) => (typeof a === 'string' ? 1 : 0) - (typeof b === 'string' ? 1 : 0))
    /** @type {{ text: string, spans: [number, number][], opened: number, folded: number } | null} */
    let best = null
    for (const description of treesOf(hit.char)) {
      let root = description, opened = 0, folded = 0, ok = true
      /** @type {number[][]} */
      const paths = []
      /** @type {{ path: number[], original: Tree }[]} */
      const marked = []
      for (const element of ordered) {
        const found = typeof element === 'string' ? placeLeaf(element, root, 0) : find(toPattern(element), root, 0)
        if (!found) { ok = false; break }
        root = found.tree
        opened += found.opened
        folded += found.folded
        paths.push(found.path)
        // A repeated element takes a distinct occurrence: hide this one from the next placement.
        if (repeated.has(elementKey(element))) {
          const original = /** @type {Tree} */ (partAt(root, found.path))
          marked.push({ path: found.path, original })
          root = /** @type {Tree} */ (replaceAt(root, found.path, `\u0000${marked.length}`))
        }
      }
      for (const { path, original } of marked) root = /** @type {Tree} */ (replaceAt(root, path, original))
      if (!ok) continue
      const shown = written(root, paths), length = [...shown.text].length
      if (!best || folded < best.folded || (folded === best.folded && (opened < best.opened || (opened === best.opened && length < [...best.text].length))))
        best = { ...shown, opened, folded }
    }
    return best ? { ...hit, sequence: best.text, spans: best.spans } : hit
  }

  /** A structure's key, with leaves folded; equal keys name the same concrete element. @param {import('./ids.js').Part} part @returns {string} */
  function elementKey(part) {
    if (typeof part === 'string') return fold(part)
    if (part === null) return UNKNOWN
    return sameOperator(operatorToken(part)) + '(' + part.parts.map(elementKey).join(',') + ')'
  }

  /** Whether `element` stands exactly at `data`, its leaves folded and ？ matching any part.
   * @param {import('./ids.js').Part} element @param {Tree} data @returns {boolean} */
  function matchesElement(element, data) {
    if (element === null || element === UNKNOWN) return true
    if (typeof element === 'string') return typeof data === 'string' && fold(data) === fold(element)
    if (typeof data === 'string') return false
    return data.op === sameOperator(operatorToken(element)) && data.parts.length === element.parts.length
      && element.parts.every((part, i) => matchesElement(part, data.parts[i]))
  }

  /**
   * How many times `element` stands in `data`, opening encoded components to reach it. Of several
   * descriptions of one component, the one that holds the most counts; they are alternatives, not
   * copies of each other.
   * @param {import('./ids.js').Node} element @param {Tree} data @param {number} depth
   */
  function countElement(element, data, depth) {
    if (typeof data === 'string') {
      if (depth >= OPEN_DEPTH || data === UNKNOWN || unencoded(data) !== null) return 0
      let best = 0
      for (const tree of treesOf(data)) best = Math.max(best, countElement(element, tree, depth + 1))
      return best
    }
    let count = matchesElement(element, data) ? 1 : 0
    // A subtraction's operands do not necessarily survive in the resulting character.
    if (data.op !== '㇯') for (const part of data.parts) count += countElement(element, part, depth)
    return count
  }

  /** Whether a character holds a structure element at least `n` times.
   * @param {import('./ids.js').Node} element @param {string} char @param {number} n */
  function holdsElement(element, char, n) {
    for (const tree of treesOf(char)) if (countElement(element, tree, 0) >= n) return true
    return false
  }
  /** A tree written out, with the code-point span of the part at each of `paths`. @param {Tree} tree @param {number[][]} paths */
  function written(tree, paths) {
    const out = /** @type {string[]} */ ([]), spans = /** @type {[number, number][]} */ ([])
    let at = 0
    /** @param {Tree} t @param {number[]} path */
    const write = (t, path) => {
      const marks = paths.filter(p => p.length === path.length && p.every((x, i) => x === path[i]))
      const start = at
      if (typeof t === 'string') { out.push(t); at += [...t].length } else { out.push(t.op); at += [...t.op].length; t.parts.forEach((p, i) => write(p, [...path, i])) }
      for (const _ of marks) spans.push([start, at])
    }
    write(tree, [])
    return { text: out.join(''), spans }
  }

  /** The encoded parts named in a character's descriptions, including parts of those parts.
   * @param {string} char @param {number} limit @returns {{ hits: Hit[], total: number }} */
  function partsOf(char, limit) {
    /** @type {Map<string, number>} */
    const depths = new Map()
    const root = lookupChar(char)
    /** @type {[string, number][]} */
    const queue = [[root, 0]]
    const visited = new Set([root])
    for (let i = 0; i < queue.length; i++) {
      const [current, depth] = queue[i]
      /** @param {Tree} tree */
      const visit = tree => {
        if (typeof tree !== 'string') {
          // A subtraction's operands do not necessarily survive in the resulting character.
          if (tree.op !== '㇯') tree.parts.forEach(visit)
          return
        }
        const base = lookupChar(tree)
        if (base === root || base === current || tree === UNKNOWN || unencoded(tree) !== null || !isComponent(tree)) return
        if (!depths.has(tree)) depths.set(tree, depth + 1)
        if (!visited.has(base)) { visited.add(base); queue.push([base, depth + 1]) }
      }
      for (const tree of treesOf(current)) visit(tree)
      // Some entries are aliases expressed as a single component rather than an IDS.
      for (const text of table.get(current) ?? []) {
        const list = tokens(text)
        if (list.length === 1 && !isSequence(text)) visit(list[0])
      }
    }
    const sorted = [...depths].sort((a, b) => a[1] - b[1] || tier(a[0]) - tier(b[0])
      || /** @type {number} */ (a[0].codePointAt(0)) - /** @type {number} */ (b[0].codePointAt(0)))
    const hits = sorted.slice(0, limit).map(([part, depth]) => {
      const described = table.get(lookupChar(part)) ?? []
      const description = described.find(isEncodedDescription) ?? described.find(isDescription)
      return { char: part, sequence: description ?? part, spans: [], score: depth }
    })
    return { hits, total: sorted.length }
  }

  /** The containing lookup, including single-component alias descriptions.
   * @param {string} part @param {number} limit @returns {{ hits: Hit[], total: number }} */
  function containingPart(part, limit) {
    const firstLeaf = parseQuery(part).terms[0]?.leaves[0]
    // A part never contains itself, though a kana may contain a lookalike of its own shape.
    const excludeSelf = !firstLeaf || (typeof firstLeaf === 'string' ? [firstLeaf] : firstLeaf.anyOf).map(fold).includes(fold(part))
    /** @type {Map<string, { char: string, exact: boolean }[]>} */
    const aliases = new Map()
    for (const [char, descriptions] of table) for (const text of descriptions) {
      const list = tokens(text)
      if (list.length !== 1 || list[0] === char || isSequence(text) || unencoded(list[0]) !== null || !isComponent(list[0])) continue
      const key = fold(list[0])
      if (!aliases.has(key)) aliases.set(key, [])
      aliases.get(key)?.push({ char, exact: list[0] === part })
    }
    /** @type {{ char: string, folded: boolean }[]} */
    const queue = [{ char: part, folded: false }]
    const seen = new Set([fold(part)])
    /** @type {Map<string, Hit>} */
    const found = new Map()
    /** @param {string} key @param {boolean} [fromFolded] */
    const addAliases = (key, fromFolded = false) => {
      for (const { char, exact } of aliases.get(key) ?? []) {
        const folded = fromFolded || !exact
        const score = folded ? FOLD_PENALTY : 0
        const old = found.get(char)
        if ((char !== part || !excludeSelf) && (!old || score < old.score)) found.set(char, { char, sequence: char, spans: [], score })
        const f = fold(char)
        if (!seen.has(f)) { seen.add(f); queue.push({ char, folded }) }
      }
    }
    if (firstLeaf) for (const key of choices(firstLeaf)) addAliases(key)
    for (let i = 0; i < queue.length; i++) {
      const { char: current, folded } = queue[i]
      // An alias is a literal component in the source data, even when it looks like kana
      // that the ordinary query parser treats as a visual substitute.
      for (const hit of search(current, { limit: Infinity, literal: i > 0 }).hits) {
        const entry = folded ? { ...hit, score: hit.score + FOLD_PENALTY } : hit
        const old = found.get(entry.char)
        if ((i === 0 || entry.char !== part || !excludeSelf) && (!old || entry.score < old.score)) found.set(entry.char, entry)
        addAliases(fold(entry.char), folded || entry.score >= FOLD_PENALTY)
      }
      addAliases(fold(current), folded)
    }
    const sorted = [...found.values()].sort((a, b) => a.score - b.score || tier(a.char) - tier(b.char)
      || /** @type {number} */ (a.char.codePointAt(0)) - /** @type {number} */ (b.char.codePointAt(0)))
    return { hits: sorted.slice(0, limit), total: sorted.length }
  }

  /**
   * The characters `query` finds, closest first, at most `limit`, and how many there are. With
   * `all`, every matching character is also returned in order, however few hits are written.
   * @param {string} query
   * @param {{ limit?: number, literal?: boolean, componentLookup?: boolean, all?: boolean, reassociate?: boolean }} [options]
   * @returns {{ hits: Hit[], total: number, characters?: string, problem?: 'empty' | 'extra' | 'terms' }}
   */
  function search(query, { limit = 60, literal = false, componentLookup = true, all = false, reassociate = true } = {}) {
    // zi.tools uses a wildcard on one side of ㇯ for component lookup. An empty editor slot
    // means the same thing for search, while ？ remains accepted in imported expressions.
    const special = componentLookup ? componentQuery(query) : null
    if (special?.kind === 'containing') return containingPart(special.char, limit)
    if (special?.kind === 'parts') return partsOf(special.char, limit)
    const normalized = (query ?? '').split(/[\s\u3000]+/).map(term => term ? normalizeTerm(term) : term).join(' ')
    const { terms, problem } = parseQuery(normalized, { literal })
    if (problem) return { hits: [], total: 0, problem }
    /** Fallback for single-structure queries whose grouping differs from the table's (e.g. ⿸尼日 → ⿸尸⿱匕日 → 㞓). */
    const tryReassociated = () => {
      if (!reassociate || terms.length !== 1 || terms[0].kind !== 'structure') return null
      const parsed = parse(terms[0].text, { open: true })
      if (parsed.problem || !isNode(parsed.tree)) return null
      /** @param {string} char @returns {import('./ids.js').Node[]} */
      const expand = char => {
        /** @type {import('./ids.js').Node[]} */
        const out = []
        for (const text of table.get(char) ?? []) {
          const p = parse(text).tree
          if (p && typeof p !== 'string') out.push(p)
        }
        return out
      }
      const variants = reassociateTrees(parsed.tree, expand)
      if (!variants.length) return null
      /** @type {Map<string, Hit>} */
      const byChar = new Map()
      /** @type {Set<string>} */
      const allChars = new Set()
      for (const variant of variants) {
        const res = search(write(variant), { limit: Infinity, literal, componentLookup: false, all, reassociate: false })
        if (res.problem) continue
        for (const hit of res.hits) {
          const prior = byChar.get(hit.char)
          if (!prior || hit.score < prior.score) byChar.set(hit.char, hit)
        }
        if (all && res.characters) for (const c of res.characters) allChars.add(c)
      }
      if (!byChar.size) return null
      const sorted = [...byChar.values()]
        .sort((a, b) => a.score - b.score || tier(a.char) - tier(b.char) || /** @type {number} */ (a.char.codePointAt(0)) - /** @type {number} */ (b.char.codePointAt(0)))
      const hits = sorted.slice(0, limit)
      const characters = all ? [...allChars]
        .sort((a, b) => tier(a) - tier(b) || /** @type {number} */ (a.codePointAt(0)) - /** @type {number} */ (b.codePointAt(0)))
        .join('') : undefined
      return { hits, total: all ? allChars.size : byChar.size, ...(all ? { characters } : {}) }
    }
    const by = index()
    // Each leaf needs one of its alternatives. Keep the descriptions' keys separate: an イ
    // query may find 人 or 井, but a literal 人 query must never start finding 井.
    const requested = terms.map(term => term.leaves.map(leaf => choices(leaf)
      .map(k => keyOf.get(k)).filter((id) => id !== undefined)))
    const consistent = terms.map((term, i) => term.kind === 'components' && requested[i].length > 1
      ? consistentRun(requested[i]) : null)
    const required = requested.map((leaves, i) => {
      const all = leaves.slice(), term = terms[i]
      if (term.kind === 'structure') {
        /** @param {Pattern} p */
        const ops = p => { if (p && typeof p !== 'string' && !('anyOf' in p)) { const id = keyOf.get(p.op); all.push(id === undefined ? [] : [id]); p.parts.forEach(ops) } }
        ops(term.tree)
      }
      return all
    })
    if (required.some(needs => needs.some(ids => !ids.length))) return tryReassociated() ?? { hits: [], total: 0 }
    // Literal target tokens requested by component-run terms, so matches using exact characters as
    // typed rank ahead of characters reached only through form equivalents.
    /** @type {Map<string, number>} */
    const literalSlot = new Map()
    /** @type {string[]} */
    const slotToken = []
    /** @type {Set<number>} */
    const targetFoldIds = new Set()
    const literalNeeds = terms.map(term => term.kind !== 'components' ? [] : term.leaves.map(leaf => {
      const tokens = typeof leaf === 'string' ? [leaf] : leaf.anyOf
      return tokens.map(tok => {
        let slot = literalSlot.get(tok)
        if (slot === undefined) { slot = slotToken.length; literalSlot.set(tok, slot); slotToken.push(tok) }
        const fid = keyOf.get(fold(tok))
        if (fid !== undefined) targetFoldIds.add(fid)
        return slot
      })
    }))
    const slotCount = slotToken.length
    const ZERO_SLOTS = new Int32Array(slotCount)
    /** @type {Map<string, Int32Array>} */
    const literalCache = new Map()
    /** @type {Set<string>} */
    const literalCut = new Set()
    /** @param {string} c @param {Set<string>} path @returns {Int32Array} */
    function literalOf(c, path) {
      const cached = literalCache.get(c)
      if (cached) return cached
      if (path.has(c) || path.size > 12) { for (const p of path) literalCut.add(p); return ZERO_SLOTS }
      const holds = held.get(c) ?? EMPTY_HELD
      let possible = false
      for (const fid of targetFoldIds) if (countIn(holds, fid)) { possible = true; break }
      if (!possible) { literalCache.set(c, ZERO_SLOTS); return ZERO_SLOTS }
      path.add(c)
      const best = new Int32Array(slotCount)
      for (const t of treesOf(c)) {
        const got = literalIn(t, c, path)
        for (let j = 0; j < slotCount; j++) if (got[j] > best[j]) best[j] = got[j]
      }
      path.delete(c)
      if (literalCut.has(c) && path.size) literalCut.delete(c)
      else { literalCut.delete(c); literalCache.set(c, best) }
      return best
    }
    /** @param {Tree} t @param {string} owner @param {Set<string>} path @returns {Int32Array} */
    function literalIn(t, owner, path) {
      const counts = new Int32Array(slotCount)
      /** @param {Tree} node */
      const walk = node => {
        if (typeof node !== 'string') { if (node.op !== '㇯') node.parts.forEach(walk); return }
        if (node === UNKNOWN || unencoded(node) !== null || node === owner) return
        const slot = literalSlot.get(node)
        if (slot !== undefined) counts[slot]++
        const inner = literalOf(node, path)
        for (let j = 0; j < slotCount; j++) counts[j] += inner[j]
      }
      walk(t)
      const selfSlot = literalSlot.get(owner)
      if (selfSlot !== undefined) counts[selfSlot] = 0
      return counts
    }
    // Start with the rarest union of alternative postings, never their Cartesian product.
    const groups = new Map(required.flat().map(ids => [ids.join(','), ids]))
    const rarest = [...groups.values()].sort((a, b) =>
      a.reduce((n, id) => n + (by.of.get(id)?.length ?? 0), 0) - b.reduce((n, id) => n + (by.of.get(id)?.length ?? 0), 0))[0]
    if (!rarest) return { hits: [], total: 0 }
    // A kana or Hangul shape finds the descriptions written with it first; its lookalikes are the
    // fallback. Only shapes some description holds are counted.
    const shapes = terms.map(term => term.leaves.flatMap(leaf => typeof leaf === 'string' ? [] : [keyOf.get(fold(leaf.shape))])
      .filter(id => id !== undefined))
    /** How many leaves of `t` are the shape with key `id`. @param {Tree} t @param {number} id @returns {number} */
    const bears = (t, id) => typeof t === 'string' ? Number(keyOf.get(fold(t)) === id) : t.parts.reduce((n, part) => n + bears(part, id), 0)
    /** How many of `ids` are left over once each takes one of the `have` written copies of its shape.
     * @param {number[]} ids @param {(id: number) => number} have */
    const unwritten = (ids, have) => {
      /** @type {Map<number, number>} */
      const wanted = new Map()
      for (const id of ids) wanted.set(id, (wanted.get(id) ?? 0) + 1)
      let left = 0
      for (const [id, n] of wanted) left += Math.max(0, n - have(id))
      return left
    }
    const first = new Set(rarest.flatMap(id => [...(by.of.get(id) ?? [])]))
    /** @type {{ char: string, tree: Tree, paths: number[][], score: number }[]} */
    const found = []
    for (const c of first) {
      const char = by.chars[c], holds = /** @type {Int32Array} */ (held.get(char))
      if (required.some(needs => !allocate(needs, id => countIn(holds, id)))) continue
      // Every structure term placed in one of the character's descriptions; the closest wins.
      /** @type {{ tree: Tree, paths: number[][], score: number, lookalikes: number, folded: number } | null} */
      let best = null
      for (const tree of treesOf(char)) {
        /** @param {Tree} t @returns {number} */
        const count = t => typeof t === 'string' ? 1 : t.parts.reduce((n, p) => n + count(p), 0)
        let root = tree, score = 0, lookalikes = 0, folded = 0, ok = true
        /** @type {number[][]} */
        const paths = []
        for (const [i, term] of terms.entries()) {
          if (term.kind !== 'structure') continue
          const found = find(term.tree, root, 0)
          if (!found) { ok = false; break }
          root = found.tree
          paths.push(found.path)
          score += found.depth * 4 + found.opened * 2
          const matched = /** @type {Tree} */ (partAt(root, found.path))
          lookalikes += unwritten(shapes[i], id => bears(matched, id))
          folded += found.folded
        }
        if (!ok) continue
        // Every components term held by this one description, not by several together. A component
        // inside it counts the most any one of its own descriptions holds of each part.
        const runs = terms.filter(term => term.kind === 'components')
        if (runs.length) {
          const holds = holdingsIn(tree, char, new Set([char]))
          if (terms.some((term, i) => term.kind === 'components'
            && (!allocate(requested[i], id => holds.get(id) ?? 0) || consistent[i]?.(tree, char) === false))) continue
          terms.forEach((term, i) => { if (term.kind === 'components') lookalikes += unwritten(shapes[i], id => holds.get(id) ?? 0) })
          if (slotCount) {
            const lit = literalIn(tree, char, new Set([char]))
            for (let i = 0; i < terms.length; i++) {
              if (terms[i].kind !== 'components') continue
              const assigned = allocate(literalNeeds[i], slot => lit[slot], true) ?? []
              for (const id of assigned) if (id === -1) folded++
            }
          }
        }
        // Match top-level components with the same allocation used for counts, preferring literal
        // top-level components before folded equivalents.
        terms.forEach((term, i) => {
          if (term.kind !== 'components') return
          /** @type {Map<number, number>} */
          const top = new Map()
          const topLit = new Int32Array(slotCount)
          /** @param {Tree} t */
          const collect = t => {
            if (typeof t === 'string') {
              const slot = literalSlot.get(t)
              if (slot !== undefined) topLit[slot]++
              const id = keyOf.get(fold(t))
              if (id !== undefined) top.set(id, (top.get(id) ?? 0) + 1)
            } else t.parts.forEach(collect)
          }
          collect(tree)
          const foldAssigned = allocate(requested[i], id => top.get(id) ?? 0, true)
          const litAssigned = slotCount ? allocate(literalNeeds[i], slot => topLit[slot], true) : []
          score += (foldAssigned ?? []).filter(id => id === -1).length
            + (litAssigned ?? []).filter(id => id === -1).length
        })
        score = score * 10 + count(tree)
        if (best === null || lookalikes < best.lookalikes || (lookalikes === best.lookalikes
          && (folded < best.folded || (folded === best.folded && score < best.score))))
          best = { tree: root, paths, score, lookalikes, folded }
      }
      if (!best) continue
      // The whole description matched literally comes first; a description with more parts, later,
      // and a whole description reached only through folding ranks with the other folded matches.
      const exact = terms.length === 1 && terms[0].kind === 'structure' && best.paths[0]?.length === 0
        && literally(terms[0].tree, best.tree)
        && !EMPTY_MARKS.some(mark => terms[0].text.includes(mark)) && !terms[0].text.includes(UNKNOWN)
      found.push({ char, tree: best.tree, paths: best.paths, score: (exact ? -EXACT : 0) + best.lookalikes * LOOKALIKE + best.folded * FOLD_PENALTY + best.score + tier(char) * 15 })
    }
    if (!found.length) {
      const fallback = tryReassociated()
      if (fallback) return fallback
    }
    found.sort((a, b) => a.score - b.score || tier(a.char) - tier(b.char) || /** @type {number} */ (a.char.codePointAt(0)) - /** @type {number} */ (b.char.codePointAt(0)))
    // Only the hits handed back are written out, with their spans.
    const hits = found.slice(0, limit).map(({ char, tree, paths, score }) => {
      const { text, spans } = written(tree, paths)
      // Allocate highlighted occurrences too, preferring literal matches before folded equivalents
      // so overlapping alias families do not reuse a leaf or highlight an equivalent over a literal.
      terms.forEach((term, i) => {
        if (term.kind !== 'components') return
        const writtenTokens = tokens(text)
        const litCounts = new Int32Array(slotCount)
        /** @type {Map<number, number>} */
        const counts = new Map()
        for (const token of writtenTokens) {
          const slot = literalSlot.get(token)
          if (slot !== undefined) litCounts[slot]++
          const id = keyOf.get(fold(token))
          if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + 1)
        }
        const litAssigned = allocate(literalNeeds[i], slot => litCounts[slot], true) ?? []
        /** @type {Map<string, number>} */
        const literalWanted = new Map()
        /** @type {number[][]} */
        const remainingNeeds = []
        litAssigned.forEach((slot, j) => {
          if (slot === -1) remainingNeeds.push(requested[i][j])
          else {
            const tok = slotToken[slot]
            literalWanted.set(tok, (literalWanted.get(tok) ?? 0) + 1)
            const fid = keyOf.get(fold(tok))
            if (fid !== undefined) counts.set(fid, (counts.get(fid) ?? 0) - 1)
          }
        })
        const foldedAssigned = allocate(remainingNeeds, id => counts.get(id) ?? 0, true) ?? []
        /** @type {Map<number, number>} */
        const foldedWanted = new Map()
        for (const id of foldedAssigned) if (id !== -1) foldedWanted.set(id, (foldedWanted.get(id) ?? 0) + 1)
        let at = 0
        for (const token of writtenTokens) {
          const len = [...token].length, id = keyOf.get(fold(token))
          if (literalWanted.get(token)) { spans.push([at, at + len]); literalWanted.set(token, /** @type {number} */ (literalWanted.get(token)) - 1) }
          else if (id !== undefined && foldedWanted.get(id)) { spans.push([at, at + len]); foldedWanted.set(id, /** @type {number} */ (foldedWanted.get(id)) - 1) }
          at += len
        }
      })
      return { char, sequence: text, spans, score }
    })
    return { hits, total: found.length, ...(all ? { characters: found.map(found => found.char).join('') } : {}) }
  }
  const structural = createStructuralSearch(table, { forms: structuralForms })
  /** Characters whose description shares the top-level shape of `text` with one operand free,
   * best matches first; a character described by `text` itself stays out.
   * @param {string} text @param {{ limit?: number }} [options] */
  function similar(text, { limit = 60 } = {}) {
    const parsed = parse(text, { open: true })
    if (parsed.problem || !isNode(parsed.tree) || nextEmpty(parsed.tree) !== null) return { hits: [], total: 0 }
    const wanted = write(parsed.tree)
    /** @param {string} char */
    const exactly = char => (table.get(char) ?? []).some(sequence => sequence === wanted)
    /** Each character once, with the best score any operand pattern gave it. @type {Map<string, Hit>} */
    const byChar = new Map()
    for (const pattern of similarStructures(text)) {
      for (const hit of search(pattern, { limit: Infinity }).hits) {
        if (exactly(hit.char)) continue
        const prior = byChar.get(hit.char)
        if (!prior || hit.score < prior.score) byChar.set(hit.char, hit)
      }
    }
    // The common ideographs first, then the rarer, then by code point: a similar list reads better
    // than two operand patterns each keeping their own order.
    const hits = [...byChar.values()]
      .sort((a, b) => a.score - b.score || tier(a.char) - tier(b.char)
        || /** @type {number} */ (a.char.codePointAt(0)) - /** @type {number} */ (b.char.codePointAt(0)))
      .slice(0, Math.max(0, limit))
    return { hits, total: byChar.size }
  }

  /**
   * The characters holding every element of an IDS pattern, whatever structure joins them: each
   * top-level operand is found anywhere in the character, at any depth and in any arrangement.
   * `⿰木口` therefore finds 杏, 呆 and any other character holding 木 and 口; `⿰⿰木木口` asks for
   * a `⿰木木` subtree and a 口. `|` separates alternatives, as in whole-character search.
   * @param {string} query
   * @param {{ limit?: number }} [options]
   * @returns {{ hits: Hit[], total: number, characters: string, problem?: 'empty' | 'pattern' }}
   */
  function unknownStructure(query, { limit = 60 } = {}) {
    const texts = (query ?? '').split('|').map(text => normalizeTerm(text.replace(/\s/gu, '')))
    if (!texts.some(Boolean)) return { hits: [], total: 0, characters: '', problem: 'empty' }
    if (texts.length > 8 || texts.some(text => !text)) return { hits: [], total: 0, characters: '', problem: 'pattern' }
    /** @type {{ terms: string[], elements: (string | import('./ids.js').Node)[] }[]} */
    const alternatives = []
    for (const text of texts) {
      const parsed = unknownStructureTerms(text)
      if (parsed.problem) return { hits: [], total: 0, characters: '', problem: parsed.problem }
      alternatives.push({ terms: parsed.terms, elements: parsed.elements })
    }
    /** @type {Map<string, Hit>} */
    const byChar = new Map()
    /** @type {Set<string>} */
    const all = new Set()
    for (const { terms, elements } of alternatives) {
      const found = search(terms.join(' '), { limit, componentLookup: false, all: true })
      if (found.problem) return { hits: [], total: 0, characters: '', problem: found.problem === 'empty' ? 'empty' : 'pattern' }
      // The description search places each structure term independently, so two equal compound
      // operands could both stand on one subtree. Count those operands before accepting a hit.
      /** @type {Map<string, { element: import('./ids.js').Node, count: number }>} */
      const repeated = new Map()
      for (const element of elements) {
        if (typeof element === 'string') continue
        const key = elementKey(element), held = repeated.get(key)
        if (held) held.count++
        else repeated.set(key, { element, count: 1 })
      }
      const needs = [...repeated.values()].filter(need => need.count > 1)
      /** @param {string} char */
      const enough = char => needs.every(need => holdsElement(need.element, char, need.count))
      for (const hit of found.hits) {
        if (!enough(hit.char)) continue
        const shown = showElements(hit, elements), prior = byChar.get(shown.char)
        if (!prior || shown.score < prior.score) byChar.set(shown.char, shown)
      }
      for (const char of found.characters ?? '') if (enough(char)) all.add(char)
    }
    const hits = [...byChar.values()]
      .sort((a, b) => a.score - b.score || tier(a.char) - tier(b.char)
        || /** @type {number} */ (a.char.codePointAt(0)) - /** @type {number} */ (b.char.codePointAt(0)))
      .slice(0, Math.max(0, limit))
    const characters = [...all]
      .sort((a, b) => tier(a) - tier(b) || /** @type {number} */ (a.codePointAt(0)) - /** @type {number} */ (b.codePointAt(0)))
      .join('')
    return { hits, total: all.size, characters }
  }

  /** @type {Map<string, { char: string, seq: string, exact: boolean }[]> | null} */
  let wholeLiteral = null
  /** @type {Map<string, { char: string, seq: string, exact: boolean }[]> | null} */
  let wholeFolded = null

  const HAN_CHAR = /^\p{Script=Han}$/u

  function ensureWholeIndex() {
    if (wholeLiteral && wholeFolded) return { literal: wholeLiteral, folded: wholeFolded }
    wholeLiteral = new Map()
    wholeFolded = new Map()
    for (const [char, seqs] of table) {
      if (!HAN_CHAR.test(char)) continue
      for (const seq of seqs) {
        const split = wholeSplit(seq)
        if (!split) continue
        const litKey = split.operands.join('')
        let litList = wholeLiteral.get(litKey)
        if (!litList) wholeLiteral.set(litKey, litList = [])
        litList.push({ char, seq, exact: true })
        const foldKey = split.operands.map(fold).join('')
        let foldList = wholeFolded.get(foldKey)
        if (!foldList) wholeFolded.set(foldKey, foldList = [])
        foldList.push({ char, seq, exact: foldKey === litKey })
      }
    }
    return { literal: wholeLiteral, folded: wholeFolded }
  }

  /**
   * Intersect two sorted Int32Arrays of character indices.
   * @param {Int32Array} a @param {Int32Array} b @returns {number[]}
   */
  function intersectSorted(a, b) {
    /** @type {number[]} */
    const out = []
    let i = 0, j = 0
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { out.push(a[i]); i++; j++ }
      else if (a[i] < b[j]) i++
      else j++
    }
    return out
  }

  /**
   * Highlight matching parts in `seq` as `[start, end]` code-point spans.
   * @param {string} seq @param {Set<string>} targetLiteral @param {Set<string>} targetFolded
   * @returns {[number, number][]}
   */
  function highlightParts(seq, targetLiteral, targetFolded) {
    const cps = [...seq]
    /** @type {[number, number][]} */
    const spans = []
    for (let i = 0; i < cps.length; i++) {
      if (targetLiteral.has(cps[i]) || targetFolded.has(fold(cps[i]))) {
        if (spans.length && spans[spans.length - 1][1] === i) spans[spans.length - 1][1] = i + 1
        else spans.push([i, i + 1])
      }
    }
    return spans
  }

  /**
   * Component recombination: split 2–3 Han characters into their top-level components and find
   * characters formed by recombining those elements (`recombined`), plus characters holding a
   * cross-character pair of those elements within two levels of decomposition (`contained`).
   * @param {string} query
   * @param {{ limit?: number }} [options]
   * @returns {{ elements: string[], recombined: Hit[], contained: Hit[], totalRecombined: number, totalContained: number, problem?: 'empty' | 'query' }}
   */
  function recombine(query, { limit = 60 } = {}) {
    const trimmed = (query ?? '').replace(/\s+/gu, '')
    if (!trimmed) return { elements: [], recombined: [], contained: [], totalRecombined: 0, totalContained: 0, problem: 'empty' }
    const chars = recombinableChars(trimmed)
    if (!chars) return { elements: [], recombined: [], contained: [], totalRecombined: 0, totalContained: 0, problem: 'query' }

    const inputSet = new Set(chars)
    const notations = chars.map(ch => table.get(ch) ?? [])
    const { elements, written } = elementsOf(chars, notations)
    const tuples = [
      ...recombinations(elements, written, chars, 2),
      ...recombinations(elements, written, chars, 3),
    ]

    const { literal: litMap, folded: foldMap } = ensureWholeIndex()
    /** @type {Map<string, Hit>} */
    const recombinedMap = new Map()
    for (const tuple of tuples) {
      const litKey = tuple.join('')
      const foldKey = tuple.map(fold).join('')
      const litSet = new Set(tuple)
      const foldSet = new Set(tuple.map(fold))
      const litHits = litMap.get(litKey) ?? []
      for (const { char, seq } of litHits) {
        if (inputSet.has(char)) continue
        const score = 0
        const prior = recombinedMap.get(char)
        if (!prior || score < prior.score) {
          recombinedMap.set(char, { char, sequence: seq, spans: highlightParts(seq, litSet, foldSet), score })
        }
      }
      const foldHits = foldMap.get(foldKey) ?? []
      for (const { char, seq, exact } of foldHits) {
        if (inputSet.has(char)) continue
        const score = exact ? 0 : FOLD_PENALTY
        const prior = recombinedMap.get(char)
        if (!prior || score < prior.score) {
          recombinedMap.set(char, { char, sequence: seq, spans: highlightParts(seq, litSet, foldSet), score })
        }
      }
    }

    const byRank = (/** @type {Hit} */ a, /** @type {Hit} */ b) =>
      a.score - b.score || tier(a.char) - tier(b.char)
      || /** @type {number} */ (a.char.codePointAt(0)) - /** @type {number} */ (b.char.codePointAt(0))

    const allRecombined = [...recombinedMap.values()].sort(byRank)

    // Cross-character pairs excluding single-stroke components (too noisy for containment).
    const pairs = crossPairs(elements.filter(el => !isSingleStrokePart(el.text)))
    const { chars: indexChars, of: partHolders } = index()
    /** @type {Set<string>} */
    const candidateChars = new Set()
    for (const [a, b] of pairs) {
      const ka = keyOf.get(fold(a)), kb = keyOf.get(fold(b))
      if (ka === undefined || kb === undefined) continue
      const la = partHolders.get(ka), lb = partHolders.get(kb)
      if (!la || !lb) continue
      for (const idx of intersectSorted(la, lb)) {
        const ch = indexChars[idx]
        if (HAN_CHAR.test(ch) && !inputSet.has(ch) && !recombinedMap.has(ch)) candidateChars.add(ch)
      }
    }

    /**
     * Check whether one IDS description `seq` holds distinct occurrences of `a` and `b` within
     * two levels of decomposition (each top-level leaf expanded into at most one of its own
     * descriptions, so incompatible alternatives are never mixed and one occurrence cannot satisfy
     * both `a` and `b`).
     * @param {string} seq @param {string} a @param {string} b
     * @returns {'literal' | 'folded' | null}
     */
    function seqHoldsPair(seq, a, b) {
      const topLeaves = tokens(seq).filter(tok => !tokenArity(tok))
      const fa = fold(a), fb = fold(b)
      /** @type {('litA' | 'litB' | 'foldA' | 'foldB')[][]} */
      const slots = topLeaves.map(leaf => {
        /** @type {Set<'litA' | 'litB' | 'foldA' | 'foldB'>} */
        const roles = new Set()
        const fl = fold(leaf)
        if (leaf === a) roles.add('litA')
        if (leaf === b) roles.add('litB')
        if (fl === fa) roles.add('foldA')
        if (fl === fb) roles.add('foldB')
        for (const subSeq of table.get(leaf) ?? []) {
          for (const subLeaf of leavesOf(subSeq)) {
            const fsub = fold(subLeaf)
            if (subLeaf === a) roles.add('litA')
            if (subLeaf === b) roles.add('litB')
            if (fsub === fa) roles.add('foldA')
            if (fsub === fb) roles.add('foldB')
          }
        }
        return [...roles]
      })
      // Distinct top-level leaf slots must satisfy a and b, or a single immediate sub-description
      // must hold two distinct leaf occurrences matching a and b (e.g. 湘 → ⿰氵相, 相 → ⿰木目).
      let hasLit = false, hasFold = false
      for (const leaf of topLeaves) {
        for (const subSeq of table.get(leaf) ?? []) {
          const subTokens = leafTokensOf(subSeq)
          let litA = 0, litB = 0, foldA = 0, foldB = 0
          for (const tok of subTokens) {
            const ft = fold(tok)
            if (tok === a) litA++
            if (tok === b) litB++
            if (ft === fa) foldA++
            if (ft === fb) foldB++
          }
          if (a === b ? litA >= 2 : litA >= 1 && litB >= 1) { hasLit = true; break }
          if (fa === fb ? foldA >= 2 : foldA >= 1 && foldB >= 1) hasFold = true
        }
        if (hasLit) break
      }
      if (!hasLit) {
        for (let i = 0; i < slots.length; i++) {
          for (let j = 0; j < slots.length; j++) {
            if (i === j) continue
            if (slots[i].includes('litA') && slots[j].includes('litB')) { hasLit = true; break }
            if (slots[i].includes('foldA') && slots[j].includes('foldB')) hasFold = true
          }
          if (hasLit) break
        }
      }
      if (hasLit) return 'literal'
      if (hasFold) return 'folded'
      return null
    }

    /** @type {Hit[]} */
    const allContained = []
    for (const ch of candidateChars) {
      const seqs = table.get(ch) ?? []
      /** @type {{ seq: string, pair: string[], literal: boolean } | null} */
      let best = null
      for (const seq of seqs) {
        for (const [a, b] of pairs) {
          const hit = seqHoldsPair(seq, a, b)
          if (!hit) continue
          if (hit === 'literal') { best = { seq, pair: [a, b], literal: true }; break }
          if (!best) best = { seq, pair: [a, b], literal: false }
        }
        if (best?.literal) break
      }
      if (!best) continue
      const litSet = new Set(best.pair)
      const foldSet = new Set(best.pair.map(fold))
      allContained.push({
        char: ch,
        sequence: best.seq,
        spans: highlightParts(best.seq, litSet, foldSet),
        score: best.literal ? 0 : FOLD_PENALTY,
      })
    }
    allContained.sort(byRank)

    const cap = Math.max(0, limit)
    return {
      elements: [...new Set(elements.map(e => e.text))],
      recombined: allRecombined.slice(0, cap),
      contained: allContained.slice(0, cap),
      totalRecombined: allRecombined.length,
      totalContained: allContained.length,
    }
  }

  return { search, similar, structure: structural.search, unknownStructure, recombine, index: () => { index() }, prepare, fold }
}
