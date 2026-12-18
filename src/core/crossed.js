// @ts-check
import { parse, write } from './ids.js'

// The crossed shapes. 㐅 and 乂 are different characters; X, ㄨ and メ are written for them, and a
// description spelled with one names no other (⿰X也 is recorded apart from ⿰㐅也 and ⿰乂也). Each is
// offered for the others as a variant of the part, and a whole description spelled with one is
// matched to the characters spelled with 㐅 or 乂.
// 渚 and 你家胡妹, Glyph Atlas #中文, 2026-12-18: https://github.com/mkpoli/glyph-atlas/issues/2752

/** The crossed shapes, Han first. */
export const CROSSED = Object.freeze(['㐅', '乂', 'X', 'ㄨ', 'メ'])
const HAN = CROSSED.filter(shape => /\p{Script=Han}/u.test(shape))
const LIMIT = 16

/** The variant family a crossed part chooses its shape from, headed by both Han shapes.
 * @type {import('../adapter/types.js').VariationFamily} */
export const crossedFamily = Object.freeze({ id: 'crossed/㐅', subjects: ['㐅'], label: '㐅・乂', forms: CROSSED.map(text => ({ id: text, text })) })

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
  /** @param {import('./ids.js').Part} part @returns {string[]} */
  const forms = part => {
    if (part === null) return []
    if (typeof part === 'string') {
      if (!isCrossed(part)) return [part]
      found = true
      return HAN
    }
    let out = ['']
    for (const child of part.parts) {
      const choices = forms(child)
      out = out.flatMap(prefix => choices.map(choice => prefix + choice)).slice(0, LIMIT)
    }
    return out.map(inner => part.op + inner)
  }
  const spellings = forms(parsed.tree)
  const typed = write(parsed.tree)
  return found ? [...new Set(spellings)].filter(sequence => sequence !== typed) : []
}
