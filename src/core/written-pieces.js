// @ts-check
import { customsOf, parse, readingOf } from './ids.js'
import { customAt } from './custom.js'

/** @typedef {{ text: string, custom: boolean }} Piece */

/** A description as runs of plain text and the components no code point names.
 * @param {string} text @returns {Piece[]} */
export function writtenPieces(text) {
  const chars = [...text]
  /** @type {Piece[]} */
  const pieces = []
  let plain = ''
  for (let at = 0; at < chars.length;) {
    const custom = customAt(chars, at)
    if (!custom) { plain += chars[at++]; continue }
    if (plain) pieces.push({ text: plain, custom: false })
    plain = ''
    pieces.push({ text: custom.text, custom: true })
    at = custom.end
  }
  if (plain) pieces.push({ text: plain, custom: false })
  // ⿲{1} describes a character by its braces and digit, so nothing in it is a component's code.
  if (pieces.some(piece => piece.custom) && readingOf(text) === 'literal') return [{ text, custom: false }]
  return pieces
}

/** Whether `drawable` answered a component with something that draws all of it as itself: no
 * subtraction, empty slot, unknown part or stand-in.
 * @param {{ text: string, approximate?: string[] }} answer */
export function drawsWhole(answer) {
  if (answer.approximate?.length || /[㇯⬚？?]/.test(answer.text)) return false
  const { tree, problem } = parse(answer.text, { open: true })
  return !problem && tree != null && !customsOf(tree).length
}
