// @ts-check
// The tokens of the sequence field: a part, an operator or a loose mark, each with the offsets a
// caret and a selection use. The engine reads the same notation, so it reads the tokens too; this
// adds what only the editor draws with, the tint of a part's place in the tree, and handles
// GA-IDS `[@…]` operator modifiers when the pinned composer tokenizer does not yet recognize them.
import { tokens as composerTokens } from '@han-compose/composer/tokens'
import { arity, gaModifierLength, modifierLength, parse, takesModifier, write } from '../core/ids.js'

/** @typedef {import('@han-compose/composer/tokens').Token} Token */

/**
 * Tokenize `text` into sequence-field spans. Delegates directly to `@han-compose/composer/tokens`
 * unless `text` contains a GA-IDS `[@…]` modifier that the pinned composer does not yet tokenize,
 * in which case `[@…]` spans are mapped back onto their owning operator tokens.
 * @param {string} text
 * @returns {Token[]}
 */
export function tokens(text) {
  if (!text || !text.includes('[@')) return composerTokens(text)
  const native = composerTokens(text)
  if (native.length) return native
  const parsed = parse(text, { open: true })
  if (parsed.problem) return []

  // Strip `[@…]` spans while recording each removed slice's original UTF-16 offset & length.
  /** @type {{ strippedAt: number, start: number, len: number, raw: string }[]} */
  const removed = []
  let stripped = ''
  let i = 0
  while (i < text.length) {
    const cp = /** @type {number} */ (text.codePointAt(i))
    const ch = String.fromCodePoint(cp)
    const chLen = ch.length
    stripped += ch
    i += chLen
    if (arity(ch) > 0) {
      const baiLen = takesModifier(ch) ? modifierLength(text, i) : 0
      if (baiLen) {
        stripped += text.slice(i, i + baiLen)
        i += baiLen
      }
      const gaLen = gaModifierLength(text, i)
      if (gaLen) {
        removed.push({ strippedAt: stripped.length, start: i, len: gaLen, raw: text.slice(i, i + gaLen) })
        i += gaLen
      }
    }
  }

  const base = composerTokens(stripped)
  if (!base.length) return []

  /** Map a UTF-16 offset in `stripped` back to its offset in `text`. @param {number} pos @param {boolean} isEnd */
  const mapPos = (pos, isEnd) => {
    let shift = 0
    for (const r of removed) {
      if (r.strippedAt < pos || (!isEnd && r.strippedAt === pos)) shift += r.len
    }
    return pos + shift
  }

  return base.map(tok => {
    const isOp = tok.text.length > 0 && arity([...tok.text][0]) > 0
    const opEnd = tok.start + tok.text.length
    const attached = isOp ? removed.find(r => r.strippedAt === opEnd) : undefined
    const isEmptySlot = tok.text === '' && tok.start === tok.end
    const start = mapPos(tok.start, false)
    const end = isEmptySlot
      ? start
      : mapPos(tok.end, true) + (removed.find(r => r.strippedAt === tok.end && isOp)?.len ?? 0)
    const tokenEnd = tok.tokenEnd !== undefined ? mapPos(tok.tokenEnd, true) + (attached ? attached.len : 0) : undefined
    const nextText = attached ? tok.text + attached.raw : tok.text
    const noteStart = tok.noteStart !== undefined ? mapPos(tok.noteStart, false) : (attached ? attached.start : undefined)
    const noteEnd = attached ? attached.start + attached.len : (tok.noteEnd !== undefined ? mapPos(tok.noteEnd, true) : undefined)
    return {
      ...tok,
      start,
      end,
      ...(tokenEnd !== undefined ? { tokenEnd } : {}),
      text: nextText,
      ...(noteStart !== undefined ? { noteStart } : {}),
      ...(noteEnd !== undefined ? { noteEnd } : {}),
    }
  })
}

/** A layer takes one pastel hue: its operands and the operator that opens it share it. A plain
 * part takes the hue of the layer it sits in. Light and dark palettes follow the component’s
 * inherited color-scheme.
 * @param {number[]} path @param {boolean} [operator] */
export function tint(path, operator = false) {
  const hue = layerHue(operator || !path.length ? path : path.slice(0, -1))
  return `light-dark(oklch(72% 0.13 ${hue}), oklch(82% 0.11 ${hue}))`
}

/** The hue of the layer an operator opens. Every operand of that operator shares it; a deeper
 * operator shifts within its branch. The root layer keeps the workshop’s base hue.
 * @param {number[]} operatorPath */
function layerHue(operatorPath) {
  return operatorPath.length
    ? [350, 210, 75][operatorPath[0] % 3] + operatorPath.slice(1).reduce((sum, n, i) => sum + (n - .5) * 24 / (i + 1), 0)
    : 305
}

/** The smallest subtree containing a nonempty text range. A range inside an operator's zi.tools or
 * GA-IDS modifier names no part: the modifier is text, not a separate part of the tree.
 * @param {Token[]} spans @param {number} start @param {number} end */
export function rangeToken(spans, start, end) {
  if (start === end) return null
  return spans.filter(token => token.start <= start && token.end >= end
    && !(token.noteStart !== undefined && start >= token.noteStart && end <= (token.noteEnd ?? token.noteStart)))
    .sort((a, b) => b.path.length - a.path.length)[0] ?? null
}

void write
