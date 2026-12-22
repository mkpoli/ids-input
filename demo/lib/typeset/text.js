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

/** The Private Use Areas the passage's own characters are written in (BMP PUA, then Plane 15 & 16). */
export const PUA_START = 0xe000
export const PUA_END = 0xf8ff
/** @type {readonly [number, number][]} */
export const PUA_RANGES = [
  [PUA_START, PUA_END],
  [0xf0000, 0xffffd],
  [0x100000, 0x10fffd],
]

/** Whether the piece needs a code point of its own: a description, or a character with marks or a selector. @param {Piece} piece */
export const ownCode = piece => piece.description || [...piece.text].length > 1

/**
 * A code point in the Private Use Area for each description and each character with marks or a
 * selector, in the order they first appear, skipping the ones the passage itself uses.
 * @param {Piece[]} list
 * @param {Map<string, number>} [kept] code points given before, kept while their pieces stay
 * @returns {Map<string, number>}
 */
export function assignPua(list, kept = new Map()) {
  const used = new Set()
  for (const piece of list) if (!ownCode(piece)) used.add(/** @type {number} */ (piece.text.codePointAt(0)))
  /** @type {Map<string, number>} */
  const map = new Map()
  const owners = [...new Set(list.filter(ownCode).map(piece => piece.text))]
  for (const text of owners) {
    const before = kept.get(text)
    if (before !== undefined && !used.has(before)) { map.set(text, before); used.add(before) }
  }
  let rangeIndex = 0
  let next = PUA_RANGES[0][0]
  for (const text of owners) {
    if (map.has(text)) continue
    while (rangeIndex < PUA_RANGES.length) {
      const [, end] = PUA_RANGES[rangeIndex]
      while (next <= end && used.has(next)) next++
      if (next <= end) break
      rangeIndex++
      if (rangeIndex < PUA_RANGES.length) next = PUA_RANGES[rangeIndex][0]
    }
    if (rangeIndex >= PUA_RANGES.length) throw new RangeError('More descriptions than the Private Use Area holds')
    map.set(text, next)
    used.add(next++)
  }
  return map
}

/**
 * The passage with each piece the font draws at a code point of its own written as that code point;
 * a piece it does not draw stays as written.
 * @param {Piece[]} list @param {Map<string, number>} pua @param {(codePoint: number) => boolean} [has]
 */
export const encoded = (list, pua, has = () => true) => list.map(piece => {
  const codePoint = pua.get(piece.text)
  return codePoint !== undefined && has(codePoint) ? String.fromCodePoint(codePoint) : piece.text
}).join('')

/** Characters Typst markup reads as syntax. */
const TYPST_SYNTAX = /[\\#*_`$<>@=\-+/~[\]'"]/g

/** Plain text as Typst markup: each line a line, blank lines between paragraphs. @param {string} text */
export const typstMarkup = text => text
  .replace(TYPST_SYNTAX, char => `\\${char}`)
  // A numbered line (`1. `) starts a list, and `...` is the ellipsis shorthand.
  .replace(/^(\s*\d+)\.(?=\s|$)/gm, '$1\\.')
  .replace(/\.{2,}/g, dots => dots.replace(/\./g, '\\.'))
  .replace(/\r\n?/g, '\n')
  .replace(/([^\n])\n(?=[^\n])/g, '$1 \\\n')
