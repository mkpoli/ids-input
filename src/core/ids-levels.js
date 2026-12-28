// @ts-check
// Three-level IDS representation, analogous to zi.tools' levels and Glyph Atlas's structure layer:
//   - `detailed`:  as written — preserves variation selectors (IVS/SVS), compatibility forms,
//                  operator modifiers, and positional radical forms (e.g. 𥫗, 扌, 氵, 艹︀).
//   - `plain`:     strips variation selectors and operator modifiers, and folds compatibility /
//                  Unicode radical code points (⺮ -> 𥫗, ⺡ -> 氵, 艹 -> 艹), while keeping
//                  positional forms distinct from full components (⿱𥫗允 vs ⿱竹⿰竹竹).
//   - `structure`: abstract component structure (構形) — folds positional radical forms back to
//                  their base component in that place (𥫗 -> 竹, 扌 -> 手, 氵/氺 -> 水, 艹 -> 艸,
//                  𧾷 -> 足, 讠 -> 言, 钅 -> 金, 纟 -> 糸, 饣 -> 食; skipping ambiguous 䒑) and
//                  folds non-disunified IRG UCV Level-1 single-character variants (戸/户 -> 戶, 内 -> 內).
import { isNode, keptTurn, parse, variantOf, write } from './ids.js'
import { compatibilitySequences } from './compatibility.js'
import { variationBase } from './variation.js'
import { withoutMarks } from './marks.js'
import data from './ids-levels-data.json' with { type: 'json' }

/**
 * @typedef {'detailed' | 'plain' | 'structure'} IdsLevel
 * @typedef {{ detailed: string, plain: string, structure: string }} IdsLevels
 */

const UCD = /** @type {Record<string, string>} */ (data.ucd)
const POSITIONAL = /** @type {Record<string, string>} */ (data.positional)
const DUPLICATES = /** @type {Record<string, string>} */ (data.duplicates ?? {})
const UCV_L1 = /** @type {Record<string, string>} */ (data.ucvL1)
const KANGXI_RADICAL = /^[\u2F00-\u2FD5]$/u

/** Places by operator and operand index. */
const SLOTS = /** @type {Record<string, readonly (string | null)[]>} */ ({
  '⿰': ['left', 'right'],
  '⿲': ['left', null, 'right'],
  '⿱': ['top', 'bottom'],
  '⿳': ['top', null, 'bottom'],
  '⿺': ['lowerLeft', null],
})

/** Normalize one leaf to Level 1 (`plain`): strip marks/VS, fold compatibility & Unicode radical code points.
 * @param {string} leaf */
function plainLeaf(leaf) {
  let ch = /** @type {string} */ (withoutMarks(leaf))
  if (!ch) return leaf
  // Strip zi.tools component variant identifiers (e.g. ⺡H -> ⺡) before folding.
  const varied = variantOf(ch)
  if (varied.variant) ch = varied.base
  // Expand compatibility ideographs (e.g. 艹 -> 艹︀) then strip variation selectors (艹︀ -> 艹).
  ch = compatibilitySequences(ch)
  ch = variationBase(ch) ?? ch
  if (KANGXI_RADICAL.test(ch)) ch = ch.normalize('NFKC')
  const seen = new Set()
  while (!seen.has(ch) && UCD[ch]) {
    seen.add(ch)
    ch = UCD[ch]
  }
  return ch
}

/** Normalize one leaf to Level 2 (`structure`): Level 1 + positional radical fold + IRG UCV Level-1 fold.
 * @param {string} leaf @param {string | null} place */
function structureLeaf(leaf, place) {
  let ch = plainLeaf(leaf)
  const seen = new Set()
  while (!seen.has(ch)) {
    seen.add(ch)
    const next = (place ? POSITIONAL[`${place}\t${ch}`] : undefined) ?? DUPLICATES[ch] ?? UCV_L1[ch]
    if (!next) break
    ch = next
  }
  return ch
}

/**
 * Rewrite an IDS `sequence` at `level` (`detailed`, `plain`, or `structure`).
 * Incomplete or unparseable text is returned unchanged.
 * @param {string} sequence
 * @param {IdsLevel} level
 * @returns {string}
 */
export function idsAtLevel(sequence, level) {
  if (!sequence || level === 'detailed') return sequence
  const parsed = parse(sequence)
  if (parsed.problem || parsed.tree == null) return sequence
  /** @param {import('./ids.js').Part} part @param {string | null} place @returns {import('./ids.js').Part} */
  const walk = (part, place) => {
    if (part === null) return null
    if (typeof part === 'string') return level === 'plain' ? plainLeaf(part) : structureLeaf(part, place)
    if (!isNode(part)) return part
    const slots = SLOTS[part.op]
    return {
      op: part.op,
      ...keptTurn(part),
      parts: part.parts.map((child, index) => walk(child, slots?.[index] ?? null)),
    }
  }
  return write(walk(parsed.tree, null))
}

/**
 * Return all three levels (`detailed`, `plain`, `structure`) for an IDS `sequence`.
 * @param {string} sequence
 * @returns {IdsLevels}
 */
export function idsLevels(sequence) {
  return {
    detailed: sequence,
    plain: idsAtLevel(sequence, 'plain'),
    structure: idsAtLevel(sequence, 'structure'),
  }
}
