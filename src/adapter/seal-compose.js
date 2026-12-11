// @ts-check
import { EMPTY, isNode, parse, write } from '../core/ids.js'
import { isSmallSeal } from './seal-data.js'
import { createSealAssociations } from './seal-associations.js'

/**
 * @typedef {{
 *   han: string,
 *   seal: string | null,
 *   char: string,
 *   tier: 'source' | 'editorial' | 'derived' | 'unresolved',
 *   basis: string,
 *   via?: string,
 *   ambiguous: boolean,
 *   alternatives: string[],
 * }} SealConvertedLeaf
 */

/**
 * @typedef {{
 *   sequence: string,
 *   complete: boolean,
 *   reconstructed: true,
 *   leaves: SealConvertedLeaf[],
 * }} HanToSealResult
 */

/**
 * @typedef {{
 *   expand?: (han: string) => string[] | null | undefined,
 *   maxDepth?: number,
 * }} HanToSealOptions
 */

const MOUND_SEAL = '\u{3FB00}' // 𿬀 (阜, left 阝)
const CITY_SEAL = '\u{3E232}' // 𾈲 (邑, right 阝)
const SEAL_TEMPLATE_RE = /^&SEAL-[A-Za-z0-9_-]+;$/

/** @param {string} part */
export const isSmallSealTemplate = part => SEAL_TEMPLATE_RE.test(part)

/** @param {string | null} parentOp @param {number} childIdx @returns {'L' | 'R' | 'T' | 'B' | null} */
function slotOf(parentOp, childIdx) {
  if (parentOp === '⿰') return childIdx === 0 ? 'L' : childIdx === 1 ? 'R' : null
  if (parentOp === '⿲') return childIdx === 0 ? 'L' : childIdx === 2 ? 'R' : null
  if (parentOp === '⿱') return childIdx === 0 ? 'T' : childIdx === 1 ? 'B' : null
  if (parentOp === '⿳') return childIdx === 0 ? 'T' : childIdx === 2 ? 'B' : null
  return null
}

/**
 * Rank a `forHan` match so `source` > `grapheme-family` > `component-form` > other editorial/derived.
 * @param {import('./seal-associations.js').HanToSealMatch} m
 */
function rankMatch(m) {
  if (m.tier === 'source') return 0
  if (m.basis === 'grapheme-family') return 1
  if (m.basis === 'component-form') return 2
  if (m.tier === 'editorial') return 3
  return 4
}

/**
 * Convert a modern Han IDS (or mixed Han/Small Seal IDS) into a reconstructed Small Seal IDS
 * (`擬構篆形`) using `data/seal-component-associations.json.gz`.
 *
 * Every returned result is explicitly marked `reconstructed: true` so synthesized Small Seal
 * compositions remain distinct from attested rubbings and editions.
 *
 * @param {string} sequence
 * @param {import('./seal-associations.js').SealAssociationsData | ReturnType<typeof createSealAssociations>} associations
 * @param {HanToSealOptions} [options]
 * @returns {HanToSealResult}
 */
export function hanToSealIds(sequence, associations, options = {}) {
  const index = 'forHan' in associations ? associations : createSealAssociations(associations)
  const expand = options.expand
  const maxDepth = options.maxDepth ?? 4
  const parsed = parse(sequence, { open: true })
  if (parsed.problem || !parsed.tree) {
    return { sequence: EMPTY, complete: false, reconstructed: true, leaves: [] }
  }
  const tree = parsed.tree

  /** @type {SealConvertedLeaf[]} */
  const leaves = []
  let complete = true

  /**
   * @param {string} han
   * @param {string | null} parentOp
   * @param {number} childIdx
   * @returns {SealConvertedLeaf | null}
   */
  function pickSeal(han, parentOp, childIdx) {
    if (isSmallSeal(han)) {
      const cp = han.codePointAt(0)?.toString(16).toUpperCase() ?? ''
      return { han, seal: `u:${cp}`, char: han, tier: 'source', basis: 'literal', ambiguous: false, alternatives: [] }
    }
    if (isSmallSealTemplate(han)) {
      const tid = `seal:${han.slice(6, -1)}`
      return { han, seal: tid, char: han, tier: 'editorial', basis: 'literal', ambiguous: false, alternatives: [] }
    }
    // Slot-aware disambiguation for 阝: left is 阜 (U+3FB00), right is 邑 (U+3E232).
    if (han === '阝' && (parentOp === '⿰' || parentOp === '⿲')) {
      const isLeft = childIdx === 0
      const ch = isLeft ? MOUND_SEAL : CITY_SEAL
      const via = isLeft ? '阜' : '邑'
      return {
        han,
        seal: isLeft ? 'u:3FB00' : 'u:3E232',
        char: ch,
        tier: 'editorial',
        basis: 'slot-disambiguated',
        via,
        ambiguous: false,
        alternatives: [isLeft ? CITY_SEAL : MOUND_SEAL],
      }
    }
    const cands = index.forHan(han, { kinds: ['character'], tiers: ['source', 'editorial'] })
      .filter(m => m.char)
      .slice()
      .sort((a, b) => rankMatch(a) - rankMatch(b) || (b.count ?? 0) - (a.count ?? 0) || (a.seal < b.seal ? -1 : a.seal > b.seal ? 1 : 0))
    if (!cands.length) return null
    const best = cands[0]
    const bestRank = rankMatch(best)
    const tied = cands.filter(c => rankMatch(c) === bestRank).map(c => /** @type {string} */ (c.char))
    const allAlts = [...new Set(cands.slice(1).map(c => /** @type {string} */ (c.char)))]
    // Also surface distinct-radical derived templates (e.g. 月 → 肉 u:3DBC8) as alternatives.
    const derivedRadicals = new Set(
      index.forHan(han, { kinds: ['template'], tiers: ['derived'] })
        .map(m => m.radical)
        .filter(Boolean)
        .map(r => index.forSeal(/** @type {string} */ (r))?.char)
        .filter(c => c && c !== best.char),
    )
    for (const c of derivedRadicals) {
      if (c && !allAlts.includes(c)) allAlts.push(c)
    }
    // Surface up to 2 slot-matched reviewed Sealie positional templates (&SEAL-...;) as alternatives.
    const slot = slotOf(parentOp, childIdx)
    if (slot) {
      const slotTemplates = index.forHan(han, { kinds: ['template'], tiers: ['editorial'] })
        .filter(m => m.slot === slot && m.seal.startsWith('seal:'))
        .slice()
        .sort((a, b) => (b.count ?? 0) - (a.count ?? 0) || (a.seal < b.seal ? -1 : a.seal > b.seal ? 1 : 0))
        .slice(0, 2)
      for (const tpl of slotTemplates) {
        const entity = `&SEAL-${tpl.seal.slice(5)};`
        if (!allAlts.includes(entity)) allAlts.push(entity)
      }
    }
    /** @type {SealConvertedLeaf} */
    const leaf = {
      han,
      seal: best.seal,
      char: /** @type {string} */ (best.char),
      tier: best.tier,
      basis: best.basis,
      ambiguous: tied.length > 1 || derivedRadicals.size > 0,
      alternatives: allAlts,
    }
    if (best.via !== undefined) leaf.via = best.via
    return leaf
  }

  /**
   * @param {import('../core/ids.js').Part} part
   * @param {string | null} parentOp
   * @param {number} childIdx
   * @param {number} depth
   * @param {Set<string>} visiting
   * @returns {import('../core/ids.js').Part}
   */
  function convert(part, parentOp, childIdx, depth, visiting) {
    if (part === null) {
      complete = false
      return null
    }
    if (isNode(part)) {
      return {
        ...part,
        parts: part.parts.map((child, idx) => convert(child, part.op, idx, depth + 1, visiting)),
      }
    }
    const direct = pickSeal(part, parentOp, childIdx)
    if (direct) {
      leaves.push(direct)
      return direct.char
    }
    if (expand && depth < maxDepth && !visiting.has(part)) {
      const nextVisiting = new Set(visiting)
      nextVisiting.add(part)
      for (const candidate of expand(part) ?? []) {
        const sub = parse(candidate)
        if (sub.problem || !sub.tree || !isNode(sub.tree)) continue
        const beforeLeaves = leaves.length
        const beforeComplete = complete
        complete = true
        const built = convert(sub.tree, parentOp, childIdx, depth + 1, nextVisiting)
        if (complete) {
          complete = beforeComplete
          return built
        }
        // Roll back partial expansion and try next alternative description.
        leaves.length = beforeLeaves
        complete = beforeComplete
      }
    }
    complete = false
    leaves.push({
      han: part,
      seal: null,
      char: EMPTY,
      tier: 'unresolved',
      basis: 'unmapped',
      ambiguous: false,
      alternatives: [],
    })
    return null
  }

  const outTree = convert(tree, null, 0, 0, new Set())
  return {
    sequence: write(outTree),
    complete,
    reconstructed: true,
    leaves,
  }
}

/**
 * Whether a parsed IDS tree contains at least one non-Small-Seal string leaf.
 * @param {import('../core/ids.js').Part | null | undefined} part
 * @returns {boolean}
 */
export function hasNonSealLeaf(part) {
  if (part == null) return false
  if (isNode(part)) return part.parts.some(hasNonSealLeaf)
  return !isSmallSeal(part) && !isSmallSealTemplate(part)
}

/**
 * Replace the `resolvedLeafIndex`-th non-null string leaf in reading order.
 * Returns null if the sequence fails to parse or the index is out of range.
 * @param {string} sequence
 * @param {number} resolvedLeafIndex
 * @param {string} replacement
 * @returns {string | null}
 */
export function replaceSealLeaf(sequence, resolvedLeafIndex, replacement) {
  const parsed = parse(sequence, { open: true })
  if (parsed.problem || parsed.tree == null || resolvedLeafIndex < 0) return null
  let seen = 0
  let replaced = false
  /** @param {import('../core/ids.js').Part} part @returns {import('../core/ids.js').Part} */
  function visit(part) {
    if (part === null) return null
    if (isNode(part)) return { ...part, parts: part.parts.map(visit) }
    if (seen++ === resolvedLeafIndex) {
      replaced = true
      return replacement
    }
    return part
  }
  const next = visit(parsed.tree)
  return replaced ? write(next) : null
}
