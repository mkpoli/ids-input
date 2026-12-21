// @ts-check
import { parse, write } from './ids.js'
import { marksOf, withMarks, withoutMarks } from './marks.js'
import { assimilationFamiliesFor } from '@han-compose/composer/assimilation-forms'

// The crossed shapes. 㐅 and 乂 are different characters; X, ㄨ and メ are written for them, and a
// description spelled with one names no other (⿰X也 is recorded apart from ⿰㐅也 and ⿰乂也). Each is
// offered for the others as a variant of the part, and a whole description spelled with one is
// matched to the characters spelled with 㐅 or 乂.
// 渚 and 你家胡妹, Glyph Atlas #中文, 2026-12-18: https://github.com/mkpoli/glyph-atlas/issues/2752

/** The crossed shapes, Han first. */
export const CROSSED = Object.freeze(['㐅', '乂', 'X', 'ㄨ', 'メ'])
const HAN = CROSSED.filter(shape => /\p{Script=Han}/u.test(shape))
const LIMIT = 16

/** The cross-script families the crossed shapes belong to (㐅 ㄨ X 〤, 乂 メ); one family takes their place. */
export const ABSORBED = Object.freeze([...new Set(CROSSED.flatMap(shape => assimilationFamiliesFor(shape).map(family => family.id)))])

/** The one variant family a crossed part chooses its shape from, headed by both Han shapes: the
 * crossed shapes, then the other members of their cross-script families (〤).
 * @type {import('../adapter/types.js').VariationFamily} */
export const crossedFamily = Object.freeze({
  id: 'crossed/㐅', subjects: ['㐅'], label: '㐅・乂',
  forms: [...new Set([...CROSSED, ...CROSSED.flatMap(shape => assimilationFamiliesFor(shape).flatMap(family => family.forms.map(form => form.text)))])]
    .map(text => ({ id: text, text })),
})

/** Whether `text` is one crossed shape. @param {string} text */
export const isCrossed = text => CROSSED.includes(text)

/**
 * The description spelled with 㐅 or 乂 wherever `text` has a crossed shape, 㐅 first, the typed
 * spelling left out: ⿰X也 gives ⿰㐅也 and ⿰乂也. Empty when `text` has no crossed shape.
 * @param {string} text
 * @returns {string[]}
 */
export function crossedSequences(text) {
  const parsed = parse(text, { open: true })
  if (parsed.problem || parsed.tree === null) return []
  let found = false
  /** Every tree the part can be, its notes and marks kept.
   * @param {import('./ids.js').Part} part @returns {import('./ids.js').Part[]} */
  const forms = part => {
    if (part === null || part === undefined) return [part]
    if (typeof part === 'string') {
      const base = withoutMarks(part)
      if (typeof base !== 'string' || !isCrossed(base)) return [part]
      found = true
      return HAN.map(shape => withMarks(shape, marksOf(part)))
    }
    /** @type {import('./ids.js').Part[][]} */
    let rows = [[]]
    for (const child of part.parts) {
      const choices = forms(child)
      rows = rows.flatMap(row => choices.map(choice => [...row, choice])).slice(0, LIMIT)
    }
    return rows.map(parts => ({ ...part, parts }))
  }
  const typed = write(parsed.tree)
  const spellings = forms(parsed.tree).map(tree => write(tree))
  return found ? [...new Set(spellings)].filter(sequence => sequence !== typed) : []
}
