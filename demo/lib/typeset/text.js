// A passage as the typesetter reads it: each description (⿰亻⿱七木) is one character, written in
// the Private Use Area of the font made for the passage, and every other character stands for
// itself.
import { arity, descriptionEnd, isSelector } from '../../../src/core/index.js'

/** @typedef {{ text: string, description: boolean }} Piece */

/** A combining mark or a variation selector, which stays with the character before it. @param {string | undefined} char */
const joins = char => char !== undefined && (isSelector(char) || /^[\p{M}\u200D]$/u.test(char))

/**
 * The passage cut into characters: a well-formed description that starts with an operator is one
 * piece, and any other character is one, its combining marks and selectors included.
 * @param {string} text
 * @returns {Piece[]}
 */
export function pieces(text) {
  const chars = [...text]
  /** @type {Piece[]} */
  const out = []
  let at = 0
  while (at < chars.length) {
    if (arity(chars[at]) > 0) {
      const end = descriptionEnd(chars, at)
      if (end > at + 1) {
        out.push({ text: chars.slice(at, end).join(''), description: true })
        at = end
        continue
      }
    }
    let end = at + 1
    while (joins(chars[end])) end++
    out.push({ text: chars.slice(at, end).join(''), description: false })
    at = end
  }
  return out
}

/** The Private Use Area the passage's descriptions are written in. */
export const PUA_START = 0xe000
export const PUA_END = 0xf8ff

/**
 * A code point in the Private Use Area for each description, in the order they first appear,
 * skipping the ones the passage itself uses.
 * @param {Piece[]} list
 * @param {Map<string, number>} [kept] code points given before, kept while their descriptions stay
 * @returns {Map<string, number>}
 */
export function assignPua(list, kept = new Map()) {
  const used = new Set()
  for (const piece of list) if (!piece.description) used.add(/** @type {number} */ (piece.text.codePointAt(0)))
  /** @type {Map<string, number>} */
  const map = new Map()
  const descriptions = [...new Set(list.filter(piece => piece.description).map(piece => piece.text))]
  for (const text of descriptions) {
    const before = kept.get(text)
    if (before !== undefined && !used.has(before)) { map.set(text, before); used.add(before) }
  }
  let next = PUA_START
  for (const text of descriptions) {
    if (map.has(text)) continue
    while (next <= PUA_END && used.has(next)) next++
    if (next > PUA_END) throw new RangeError('More descriptions than the Private Use Area holds')
    map.set(text, next)
    used.add(next++)
  }
  return map
}

/** The passage with each description written as its code point. @param {Piece[]} list @param {Map<string, number>} pua */
export const encoded = (list, pua) => list.map(piece => piece.description ? String.fromCodePoint(/** @type {number} */ (pua.get(piece.text))) : piece.text).join('')

/** Characters Typst markup reads as syntax. */
const TYPST_SYNTAX = /[\\#*_`$<>@=\-+/~[\]'"]/g

/** Plain text as Typst markup: each line a line, blank lines between paragraphs. @param {string} text */
export const typstMarkup = text => text
  .replace(TYPST_SYNTAX, char => `\\${char}`)
  .replace(/\r\n?/g, '\n')
  .replace(/([^\n])\n(?=[^\n])/g, '$1 \\\n')
