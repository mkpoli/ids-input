// The share card uses the workshop palette. IDC characters are text; button icons never enter it.
import { customLength } from '../src/core/custom.js'
import { drawingSvg } from '../src/core/preview.js'
import { scopesSvg } from '../src/document/svg.js'
import { isEditorial } from './editorial.js'

export const SIZE = { width: 1200, height: 630 }
/** @param {string} character */
export const codePoint = (character) => [...character].map(unit => `U+${/** @type {number} */ (unit.codePointAt(0)).toString(16).toUpperCase().padStart(4, '0')}`).join(' ')
// Keep these values aligned with demo/app.css; the card tests check both schemes.
export const PALETTES = {
  light: { bg: '#f3f3f6', surface: '#ffffff', subtle: '#f6f6f9', ink: '#1c1c22', muted: '#686874', line: '#e1e1e8', strong: '#c2c2cc', accent: '#2944c7', soft: '#e9edfd' },
  dark: { bg: '#111114', surface: '#1b1b20', subtle: '#16161a', ink: '#ececf2', muted: '#9d9daa', line: '#2e2e36', strong: '#4a4a55', accent: '#8ea8ff', soft: '#232c4c' },
}
const COLUMN = { left: 568, width: 540 }
const FRAME = { x: 64, y: 130, side: 432, pad: 42 }
const SEQUENCE_BOX = { centerY: 288, height: 144, leading: 1.22 }
const MAX_SIZE = 88
const MIN_SIZE = 26
const cluster = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
/** @param {string} sequence */
const cells = sequence => [...cluster.segment(sequence)].map(({ segment }) => segment)
/** @param {string} text */
export const escaped = text => text.replace(/[&<>"']/g, mark => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[mark])

const BADGE_SCALE = 0.42
const BADGE_MIN = 13
const BADGE_PAD = 0.36
const BADGE_GAP = 0.16
const SHAPE_CELL = 1.16
/** @param {number} size */
const badgeSize = size => Math.max(BADGE_MIN, Math.round(size * BADGE_SCALE * 10) / 10)
/** Short human-readable hint for a custom component token (`&X-00047;` -> `X-00047`). @param {string} token */
function customHint(token) {
  const bare = token.startsWith('&') && token.endsWith(';') ? token.slice(1, -1) : token
  const chars = [...bare]
  return chars.length > 10 ? chars.slice(0, 9).join('') + '…' : bare
}
/** Split `X-00047` into source prefix and code; codes without a prefix keep the whole hint as code. @param {string} hint */
function splitHint(hint) {
  const match = /^([A-Za-z]+)-(.+)$/.exec(hint)
  return match ? { source: match[1], code: match[2] } : { source: '', code: hint }
}
/** Rounded L-corner at `(x, y)` opening towards `(dx, dy)` (`+1|-1`), echoing the main glyph frame.
 * @param {number} x @param {number} y @param {number} dx @param {number} dy @param {number} arm @param {number} r */
function roundCorner(x, y, dx, dy, arm, r) {
  return `M${x.toFixed(1)} ${(y + dy * arm).toFixed(1)}V${(y + dy * r).toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + dx * r).toFixed(1)} ${y.toFixed(1)}H${(x + dx * arm).toFixed(1)}`
}
/** Conservative advance width of one character inside a custom pill, in badge-em units. @param {string} ch */
function badgeAdvance(ch) {
  const cp = ch.codePointAt(0) ?? 0
  if (cp >= 0x80) return 1.0
  if ('WM@%&'.includes(ch)) return 0.9
  if (/[A-Z0-9#$]/.test(ch)) return 0.72
  if ('-;:.,ilI(){}[]'.includes(ch)) return 0.42
  return 0.62
}
/** Total horizontal advance (pill + gap) of a custom token in pixels at `size`. @param {string} token @param {number} size */
function customMetrics(token, size) {
  let inner = 0
  for (const ch of token) inner += badgeAdvance(ch)
  const font = badgeSize(size)
  const pillW = Math.max(size * 1.1, inner * font + size * BADGE_PAD)
  return { font, pillW, cellW: pillW + size * BADGE_GAP }
}
/** An angle written after its operator, `[-45]`: set in one piece at the width of its own letters. */
const NOTE = /(?<=[⿰-⿿])\[[^[\]]+\]/gu
/** @param {string} text */
const isNote = text => text.length > 2 && text.startsWith('[') && text.endsWith(']')
/** A note's advance in em: brackets and signs are narrow, digits a little over half. @param {string} text */
const noteAdvance = text => [...text].reduce((sum, ch) => sum + (/[[\]-]/.test(ch) ? 0.36 : /\d/.test(ch) ? 0.56 : badgeAdvance(ch)), 0)
/**
 * Split a sequence into indivisible tokens: each custom component (`&X-00047;`, `{47}`, `&CDP-...;`,
 * `#(...)`) stays whole while everything else is segmented by grapheme cluster.
 * @param {string} sequence
 * @returns {{ text: string, custom: boolean }[]}
 */
function tokenize(sequence) {
  /** @type {{ text: string, custom: boolean }[]} */
  const out = []
  let plainStart = 0
  const flushPlain = (/** @type {number} */ end) => {
    if (end <= plainStart) return
    const plain = sequence.slice(plainStart, end)
    let from = 0
    const push = (/** @type {string} */ text) => { for (const seg of cells(text)) out.push({ text: seg, custom: false }) }
    for (const note of plain.matchAll(NOTE)) {
      push(plain.slice(from, note.index))
      out.push({ text: note[0], custom: false })
      from = note.index + note[0].length
    }
    push(plain.slice(from))
  }
  for (let at = 0; at < sequence.length;) {
    const len = customLength(sequence, at)
    if (len > 0) {
      flushPlain(at)
      out.push({ text: sequence.slice(at, at + len), custom: true })
      at += len
      plainStart = at
    } else {
      const cp = sequence.codePointAt(at) ?? 0
      at += cp > 0xffff ? 2 : 1
    }
  }
  flushPlain(sequence.length)
  return out
}

/** Pack tokens into lines of at most `COLUMN.width` pixels at `size`, never splitting a token.
 * Returns `null` if any single token exceeds `COLUMN.width`.
 * @param {{ text: string, custom: boolean }[]} tokens @param {number} size @param {Record<string, any>} [customDrawings] */
function packTokens(tokens, size, customDrawings = {}) {
  /** @type {{ text: string, custom: boolean }[][]} */
  const lines = []
  /** @type {{ text: string, custom: boolean }[]} */
  let cur = []
  let width = 0
  for (const token of tokens) {
    const w = token.custom
      ? (customDrawings[token.text] ? size * SHAPE_CELL : customMetrics(token.text, size).cellW)
      : isNote(token.text) ? size * noteAdvance(token.text) : size
    if (w > COLUMN.width + 1e-6) return null
    if (cur.length && width + w > COLUMN.width + 1e-6) {
      lines.push(cur)
      cur = [token]
      width = w
    } else {
      cur.push(token)
      width += w
    }
  }
  if (cur.length) lines.push(cur)
  return lines
}

// Fit full-width grapheme cells and indivisible custom component tokens continuously. Wrap before
// shrinking below a legible size; exceptionally long descriptions end with an ellipsis inside the
// same fixed-height region.
/** @param {string} sequence @param {Record<string, any>} [customDrawings] */
export function sequenceLayout(sequence, customDrawings = {}) {
  const tokens = tokenize(sequence)
  if (!tokens.length) return { size: MAX_SIZE, lines: [], truncated: false }
  if (tokens.every(token => !token.custom && !isNote(token.text))) {
    const characters = tokens.map(token => token.text)
    let best = { size: 0, columns: 1 }
    for (const rows of [1, 2, 3]) {
      const columns = Math.ceil(characters.length / rows)
      const heightLimit = SEQUENCE_BOX.height / (1 + (rows - 1) * SEQUENCE_BOX.leading)
      const size = Math.floor(Math.min(MAX_SIZE, COLUMN.width / columns, heightLimit) * 10) / 10
      // The largest fitting layout is monotonic in length. Ties keep fewer lines.
      if (size > best.size) best = { size, columns }
    }
    if (best.size >= MIN_SIZE) return { size: best.size, lines: chunk(characters, best.columns), truncated: false }
    const columns = Math.floor(COLUMN.width / MIN_SIZE), capacity = columns * 3
    return { size: MIN_SIZE, lines: chunk([...characters.slice(0, capacity - 1), '…'], columns), truncated: true }
  }
  let bestSize = 0
  /** @type {{ text: string, custom: boolean }[][]} */
  let bestLines = []
  for (const rows of [1, 2, 3]) {
    const heightLimit = SEQUENCE_BOX.height / (1 + (rows - 1) * SEQUENCE_BOX.leading)
    const upper = Math.floor(Math.min(MAX_SIZE, heightLimit) * 10) / 10
    if (upper <= bestSize || upper < MIN_SIZE) continue
    // Binary search for the largest size in [MIN_SIZE, upper] that packs into <= rows lines.
    let lo = MIN_SIZE, hi = upper, fit = 0
    /** @type {{ text: string, custom: boolean }[][] | null} */
    let fitLines = null
    const atUpper = packTokens(tokens, upper, customDrawings)
    const atMin = atUpper && atUpper.length <= rows ? null : packTokens(tokens, MIN_SIZE, customDrawings)
    if (atUpper && atUpper.length <= rows) {
      fit = upper
      fitLines = atUpper
    } else if (atMin && atMin.length <= rows) {
      for (let iter = 0; iter < 16; iter++) {
        const mid = Math.floor(((lo + hi) / 2) * 10) / 10
        if (mid <= lo) break
        const packed = packTokens(tokens, mid, customDrawings)
        if (packed && packed.length <= rows) { fit = mid; fitLines = packed; lo = mid } else hi = mid
      }
      if (!fitLines) { fit = MIN_SIZE; fitLines = atMin }
    }
    if (fitLines && fit > bestSize) { bestSize = fit; bestLines = fitLines }
  }
  if (bestLines.length) return { size: bestSize, lines: bestLines.map(line => line.map(token => token.text)), truncated: false }
  const kept = []
  const ellipsis = { text: '…', custom: false }
  for (const token of tokens) {
    const packed = packTokens([...kept, token, ellipsis], MIN_SIZE, customDrawings)
    if (packed && packed.length <= 3) kept.push(token)
    else break
  }
  kept.push(ellipsis)
  const packed = packTokens(kept, MIN_SIZE, customDrawings) ?? [[ellipsis]]
  return { size: MIN_SIZE, lines: packed.map(line => line.map(token => token.text)), truncated: true }
}
/** @param {string[]} characters @param {number} columns */
const chunk = (characters, columns) => {
  const lines = []
  for (let at = 0; at < characters.length; at += columns) lines.push(characters.slice(at, at + columns))
  return lines
}

/**
 * Rebind any `<text>` emoji emitted with `font-family="system-ui, sans-serif"` (from `drawingSvg`
 * or `scopesSvg`) to the card's loaded fallback face and ink colour, so `resvg` (which runs with
 * `loadSystemFonts: false`) never falls back to `Noto Sans CJK JP`'s `.notdef` box.
 * @param {string} svg @param {typeof PALETTES.light} palette @param {(cell: string | undefined) => string} faceOf
 */
function bindEmojiFaces(svg, palette, faceOf) {
  if (!svg.includes('font-family="system-ui, sans-serif"')) return svg
  return svg.replace(
    /(<text\b[^>]*?)\s+font-family="system-ui, sans-serif">([^<]*)<\/text>/g,
    (_, open, content) => {
      const face = faceOf(cellOf(content))
      const fill = /\bfill=/.test(open) ? '' : ` fill="${palette.ink}"`
      return `${open}${fill} font-family="${escaped(face)}">${content}</text>`
    },
  )
}

/** @param {Parameters<typeof drawingSvg>[0] | null} drawing @param {typeof PALETTES.light} palette */
/** A drawing placed in the frame, or the ordinal of a unit that has none. @param {any} drawing @param {typeof PALETTES.light} palette @param {(cell: string | undefined) => string} faceOf @param {number} [ordinal] */
function glyph(drawing, palette, faceOf, ordinal) {
  const { x, y, side, pad } = FRAME
  const box = side - 2 * pad, inset = 16, span = 1000 + 2 * inset
  if (!drawing) {
    const mark = ordinal === undefined ? 'Preview unavailable' : `Unit ${ordinal} unavailable`
    return `<text x="${x + side / 2}" y="${y + side / 2 + 8}" text-anchor="middle" font-size="20" fill="${palette.muted}">${mark}</text>`
  }
  return bindEmojiFaces(
    drawingSvg(drawing, { ink: palette.ink, padding: inset / 1000, placeholders: true, size: box })
      .replace(/^<svg[^>]*>/, `<svg x="${x + pad}" y="${y + pad}" width="${box}" height="${box}" viewBox="${-inset} ${-inset} ${span} ${span}">`),
    palette, faceOf,
  )
}

/**
 * A document's scoped drawing in the frame, or its sequence drawing where the layers have no scoped
 * form. The scoped drawing keeps the document's layer transforms.
 * @param {{ scopes: any, drawing: any, palette: typeof PALETTES.light, faceOf: (cell: string | undefined) => string, slots?: number[][] }} given
 */
function documentGlyph({ scopes, drawing, palette, faceOf, slots = [] }) {
  if (!scopes) return glyph(drawing, palette, faceOf)
  const { x, y, side, pad } = FRAME
  const box = side - 2 * pad, inset = 16, span = 1000 + 2 * inset
  const boxes = Array.isArray(slots) ? slots : []
  return bindEmojiFaces(
    scopesSvg(scopes, {
      ink: palette.ink, padding: inset / 1000, size: box, idPrefix: 'og-document', slots: boxes,
      emoji: drawing?.emoji ?? null, cut: drawing?.cut ?? '',
      cutLeaf: drawing?.parts?.find((/** @type {any} */ part) => part.cut)?.leaf ?? null,
    }).replace(/^<svg[^>]*>/, `<svg x="${x + pad}" y="${y + pad}" width="${box}" height="${box}" viewBox="${-inset} ${-inset} ${span} ${span}">`),
    palette, faceOf,
  )
}

/** A document title set in one line: the size the column gives it, with an ellipsis past 27 cells.
 *  @param {string} text */
function titleLine(text) {
  const characters = cells(text)
  const size = Math.min(40, Math.max(20, Math.floor(COLUMN.width / Math.max(1, characters.length))))
  const shown = characters.length > 27 ? [...characters.slice(0, 26), '…'] : characters
  return { text: shown.join(''), size }
}

const GAP = 14
/**
 * The units of a named sequence set side by side in the frame: each character the sequence writes,
 * composed on its own, then the character the sequence draws. Two units stand at the frame's height;
 * more wrap into rows of two to four. A unit with no drawing is set as its character.
 * @param {{ units: string[], drawings: (any | null)[], palette: typeof PALETTES.light, faceOf: (cell: string | undefined) => string }} given
 */
function unitsGlyph({ units, drawings, palette, faceOf }) {
  const { x, y, side, pad } = FRAME
  const box = side - 2 * pad
  const columns = units.length <= 2 ? units.length : units.length <= 6 ? 3 : 4
  const rows = Math.ceil(units.length / columns)
  const cell = Math.min(box, (box - GAP * (columns - 1)) / columns)
  const height = Math.min(cell, (box - GAP * (rows - 1)) / rows)
  const across = height * columns + GAP * (columns - 1)
  const left0 = x + pad + (box - across) / 2
  const top0 = y + pad + (box - (height * rows + GAP * (rows - 1))) / 2
  return units.map((unit, at) => {
    const left = left0 + (at % columns) * (height + GAP)
    const top = top0 + Math.floor(at / columns) * (height + GAP)
    const drawn = drawings[at]
    if (!drawn) {
      return `<text x="${(left + height / 2).toFixed(1)}" y="${(top + height / 2 + height / 5).toFixed(1)}" text-anchor="middle" font-size="${(height / 2.5).toFixed(1)}" fill="${palette.muted}">${escaped(unit)}</text>`
    }
    return bindEmojiFaces(
      drawingSvg(drawn, { ink: palette.ink, placeholders: true, size: Math.round(height) })
        .replace(/^<svg[^>]*>/, `<svg x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${height.toFixed(1)}" height="${height.toFixed(1)}" viewBox="-8 -8 1016 1016">`),
      palette, faceOf,
    )
  }).join('')
}

/** @param {typeof PALETTES.light} p */
function frame(p) {
  const { x, y, side } = FRAME
  return `<rect x="${x + 8}" y="${y + 8}" width="${side}" height="${side}" rx="22" fill="${p.soft}"/>`
    + `<rect x="${x}" y="${y}" width="${side}" height="${side}" rx="22" fill="${p.surface}" stroke="${p.line}"/>`
    + `<rect x="${x + 20}" y="${y + 20}" width="${side - 40}" height="${side - 40}" rx="8" fill="none" stroke="${p.line}"/>`
    + `<path d="M${x + 20} ${y + 52}V${y + 28}Q${x + 20} ${y + 20} ${x + 28} ${y + 20}H${x + 52}M${x + side - 52} ${y + side - 20}H${x + side - 28}Q${x + side - 20} ${y + side - 20} ${x + side - 20} ${y + side - 28}V${y + side - 52}" fill="none" stroke="${p.accent}" stroke-width="3" stroke-linecap="round"/>`
}

/**
 * The glyphemes of a description: an operator with the character it joins is one grapheme, so the
 * halves of a pair are never set apart. @param {string} sequence
 */
const glyphemes = sequence => [...cluster.segment(sequence)].map(({ segment }) => segment)

const isOperator = (/** @type {string} */ cell) => /^[⿰-⿿〾㇯]$/u.test(cell) || cell === '\u{303E}' || cell === '\u{31EF}'
/** @param {string} unit */
const cellOf = unit => isOperator(unit) ? unit : [...unit][0]
/**
 * The face each unit is set in, as the font table answers for it: an operator in the IDC face, a
 * character in its own face. `familyOf` answers for a character, so a description is asked for its
 * units.
 * @param {{ units: string[], familyOf: (character: string) => string }} given
 */
function faces({ units: given, familyOf }) {
  const sample = given.map(cellOf).find(cell => !isOperator(cell)) ?? ''
  return (/** @type {string | undefined} */ cell) => {
    if (cell === undefined || isOperator(cell)) return faceOfOperator(familyOf, cell ?? sample)
    return familyOf(cell)
  }
}
/** The face an operator is set in; the characters of the sequence keep theirs beside it. @param {(character: string) => string} familyOf @param {string} cell */
function faceOfOperator(familyOf, cell) {
  const face = cell ? familyOf(cell) : 'IDS Operators'
  return face
}

/** The styles a card names; Sans, the usual one, stays unnamed. @type {Record<string, string>} */
const FACE_NAMES = { serif: 'Serif', woodblock: 'Woodblock', fangsong: 'Fangsong', regular: 'Regular', 'pen-writing': 'Pen' }

/**
 * @param {{ sequence: string, drawing?: any, char?: string | null, familyOf?: (character: string) => string,
 *   units?: string[], drawings?: (any | null)[], customDrawings?: Record<string, any>, theme?: 'light' | 'dark', codepoint?: string, face?: string,
 *   document?: { scopes: any, title: string | null, slots?: number[][] } | null }} card
 */
export function cardSvg({ sequence, drawing = null, char = null, familyOf = () => 'Noto Sans CJK JP', units: shown, drawings = [], customDrawings = {}, theme = 'light', codepoint, document = null, face = 'sans' }) {
  const p = PALETTES[theme]
  // A sequence read with a character it does not compose draws only the cells of that character.
  const faceOf = faces({ units: shown ?? (char && codepoint ? [char] : glyphemes(sequence)), familyOf })
  const { size, lines } = sequenceLayout(sequence, customDrawings)
  const height = size * (1 + (lines.length - 1) * SEQUENCE_BOX.leading)
  const first = SEQUENCE_BOX.centerY - height / 2 + size * 0.8
  const showHint = lines.length === 1 || size >= 52
  const text = lines.map((line, row) => {
    const baseline = first + row * size * SEQUENCE_BOX.leading
    let cursor = COLUMN.left
    return line.map(character => {
      if (customLength(character, 0) === character.length) {
        const shape = customDrawings[character]
        if (shape) {
          const cellW = size * SHAPE_CELL
          const gx = cursor + (cellW - size) / 2
          const gy = baseline - size * 0.88
          const cx = cursor + cellW / 2
          const o = size * 0.05
          const arm = size * 0.24
          const r = size * 0.07
          const stroke = Math.max(2, size * 0.03)
          const left = gx - o, top = gy - o, right = gx + size + o, bottom = gy + size + o
          cursor += cellW
          const marks = `<path data-custom="true" d="${roundCorner(left, top, 1, 1, arm, r)}${roundCorner(right, bottom, -1, -1, arm, r)}" fill="none" stroke="${p.accent}" stroke-width="${stroke.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`
          const shapeSvg = bindEmojiFaces(
            drawingSvg(shape, { ink: p.ink, padding: 0, placeholders: true, size })
              .replace(/^<svg[^>]*>/, `<svg data-custom-shape="true" x="${gx.toFixed(1)}" y="${gy.toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" viewBox="0 0 1000 1000">`),
            p, faceOf,
          )
          const font = Math.max(15, Math.round(size * 0.22))
          const { source, code } = splitHint(customHint(character))
          const hint = showHint
            ? `<text data-custom-hint="true" x="${cx.toFixed(1)}" y="${(bottom + stroke / 2 + font * 1.12).toFixed(1)}" text-anchor="middle" font-family="Noto Sans CJK JP" font-size="${font}" letter-spacing="${(font * 0.04).toFixed(1)}">`
              + (source ? `<tspan fill="${p.accent}" font-weight="700">${escaped(source)}</tspan><tspan fill="${p.muted}">-</tspan>` : '')
              + `<tspan fill="${p.ink}">${escaped(code)}</tspan></text>`
            : ''
          return marks + shapeSvg + hint
        }
        const { font, pillW, cellW } = customMetrics(character, size)
        const pillH = Math.max(26, size * 0.72)
        const pillX = cursor + (cellW - pillW) / 2
        const pillY = baseline - size * 0.34 - pillH / 2
        const cx = cursor + cellW / 2
        const cy = pillY + pillH / 2 + font * 0.35
        cursor += cellW
        return `<rect x="${pillX.toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="${Math.min(12, pillH * 0.28).toFixed(1)}" fill="${p.soft}" stroke="${p.line}"/>`
          + `<text data-sequence="true" data-custom="true" x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" font-family="Noto Sans CJK JP" font-size="${font}" fill="${p.accent}">${escaped(character)}</text>`
      }
      const advance = isNote(character) ? size * noteAdvance(character) : size
      const cx = cursor + advance / 2
      cursor += advance
      return `<text data-sequence="true" x="${cx.toFixed(1)}" y="${baseline.toFixed(1)}" text-anchor="middle" font-family="${isNote(character) ? 'Noto Sans CJK JP' : escaped(faceOf(cellOf(character)))}" font-size="${size}" fill="${p.ink}">${escaped(character)}</text>`
    }).join('')
  }).join('')
  const point = codepoint ?? (char ? codePoint(char) : null)
  /** @param {string} character */
  const family = (character) => escaped(faceOf(character))
  const characterIdentity = char
    ? `<text x="568" y="398" font-size="14" fill="${p.muted}">Character</text>`
      + `<text data-character="true" x="568" y="441" font-family="${family(char)}" font-size="40" fill="${p.ink}">${escaped(char)}</text>`
      + `<path d="M656 392V440" stroke="${p.line}"/>`
      + `<text x="678" y="398" font-size="14" fill="${p.muted}">Unicode</text>`
      + `<text data-codepoint="true" x="678" y="433" font-size="22" letter-spacing="1.1" fill="${p.ink}">${escaped(point ?? '')}</text>`
      + (isEditorial(sequence, char)
        ? `<path d="M816 392V440" stroke="${p.line}"/>`
          + `<text x="838" y="398" font-size="14" fill="${p.muted}">Description</text>`
          + `<text data-editorial="true" x="838" y="433" font-size="22" fill="${p.ink}">Editorial</text>`
        : '')
    : `<text x="568" y="398" font-size="14" fill="${p.muted}">Composes</text>`
      + `<text x="568" y="436" font-size="20" fill="${p.muted}">No character at this code point</text>`
  // A document with a title says that; one without keeps the character its sequence names.
  const identity = document
    ? document.title
      ? (() => {
          const line = titleLine(document.title)
          return `<text x="568" y="398" font-size="14" fill="${p.muted}">Document</text>`
            + `<text data-document="true" x="568" y="441" font-size="${line.size}" fill="${p.ink}">${escaped(line.text)}</text>`
        })()
      : char ? characterIdentity : ''
    : characterIdentity
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Noto Sans CJK JP">`
    + `<rect width="1200" height="630" fill="${p.bg}"/>`
    + `<rect x="24" y="24" width="1152" height="582" rx="28" fill="${p.surface}" stroke="${p.line}"/>`
    + `<rect x="56" y="54" width="5" height="26" rx="2.5" fill="${p.accent}"/><text x="76" y="77" font-size="26" fill="${p.ink}">IDS Workshop</text>`
    + `<text x="1120" y="75" text-anchor="end" font-size="18" fill="${p.muted}">ids.mkpo.li</text>`
    + `<path d="M56 103H1144" stroke="${p.line}"/>`
    + frame(p)
    + (document ? documentGlyph({ scopes: document.scopes, drawing, palette: p, faceOf, slots: document.slots }) : shown ? unitsGlyph({ units: shown, drawings: drawings.length ? drawings : [drawing, ...shown.slice(1).map(() => null)], palette: p, faceOf }) : glyph(drawing, p, faceOf))
    + `<text x="568" y="${shown ? 160 : 193}" font-size="19" fill="${p.muted}">${document ? 'Shared document' : shown ? 'Characters of the description, each drawn on its own' : 'Ideographic description sequence'}${FACE_NAMES[face] ? ` · ${FACE_NAMES[face]}` : ''}</text>`
    + text + identity
    + `<path d="M568 479H1108" stroke="${p.line}"/>`
    + `<text x="568" y="520" font-size="20" fill="${p.muted}">Open in IDS Workshop</text>`
    + `<path d="M1081 513H1105M1097 505L1105 513L1097 521" fill="none" stroke="${p.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    + '</svg>'
}
