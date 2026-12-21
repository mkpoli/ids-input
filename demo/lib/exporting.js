// The drawing in the output as a file: SVG, or PNG at a pixel size, on a background, in an ink, with
// a margin; the last settings kept per viewer.
import { drawingSvg } from '../../src/core/index.js'
import { scopesSvg } from '../../src/document/index.js'
import { load, save } from './storage.js'
import { DEFAULT_CODE_POINT, DEFAULT_FONT_NAME, buildTtf, contoursFromSvg, formatCodePoint, parseCodePoint, ttfUnsupportedReason } from './ttf.js'

/** @typedef {{ format: 'svg' | 'png' | 'ttf', size: number, background: 'none' | 'white' | 'black' | 'custom', custom: string, ink: 'auto' | 'custom', inkColour: string, padding: number, placeholders: boolean, codePoint: string, fontName: string }} ExportSettings */

/** @type {ExportSettings} */
export const DEFAULTS = { format: 'png', size: 1024, background: 'white', custom: '#f4efe4', ink: 'auto', inkColour: '#1d1d21', padding: 0.06, placeholders: false, codePoint: formatCodePoint(DEFAULT_CODE_POINT), fontName: DEFAULT_FONT_NAME }
export const SIZES = [256, 512, 1024, 2048]

/** The format of a stored record. A record without it predates the PNG and white defaults. */
const VERSION = 2
/** The defaults a version 1 record was written with. A field still at its old default was not
 *  chosen, so it follows today's default. */
const PREVIOUS = { format: 'svg', background: 'none' }

/** @typedef {ExportSettings & { version?: number }} StoredExportSettings */

/** The viewer's saved settings, with the defaults for anything they did not choose. @returns {ExportSettings} */
export const storedSettings = () => {
  const saved = load('export', {})
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { ...DEFAULTS }
  const { version, ...settings } = /** @type {StoredExportSettings} */ (saved)
  /** @type {Partial<ExportSettings>} */
  const kept = { ...settings }
  if (typeof version !== 'number' || version < VERSION) {
    if (kept.format === PREVIOUS.format) delete kept.format
    if (kept.background === PREVIOUS.background) delete kept.background
  }
  return { ...DEFAULTS, ...kept }
}
/** @param {ExportSettings} settings */
export const keepSettings = settings => save('export', { ...settings, version: VERSION })

/** The background colour, or null for none. @param {ExportSettings} s */
export const backgroundOf = s => s.background === 'none' ? null : s.background === 'white' ? '#ffffff' : s.background === 'black' ? '#000000' : s.custom

/** The ink: black on a light background, white on a dark one, unless chosen. @param {ExportSettings} s */
export function inkOf(s) {
  if (s.ink === 'custom') return s.inkColour
  const back = backgroundOf(s)
  if (!back) return '#000000'
  const [r, g, b] = [1, 3, 5].map(i => parseInt(back.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.45 ? '#ffffff' : '#000000'
}

/** @param {import('../../src/adapter/types.js').Drawing} drawing @param {ExportSettings} s @param {number} [size] */
export const svgOf = (drawing, s, size = s.size) => drawingSvg(drawing, { background: backgroundOf(s), ink: inkOf(s), padding: s.padding, size, placeholders: s.placeholders })

/** @param {import('../../src/document/index.js').ScopeTree} scopes @param {ExportSettings} s @param {number} [size] @param {number[][]} [slots] @param {{ text: string, box: number[], flip?: [boolean, boolean], cut?: boolean, restored?: boolean }[]} [emoji] @param {string} [cut] @param {number | null} [cutLeaf] */
export const scopedSvgOf = (scopes, s, size = s.size, slots = [], emoji = [], cut = '', cutLeaf = null) => scopesSvg(scopes, { background: backgroundOf(s), ink: inkOf(s), padding: s.padding, size, slots: s.placeholders ? slots : [], emoji, cut, cutLeaf })

/** The SVG string as a PNG blob at its pixel size, on `back` where a colour is given (an SVG drawn
 *  without a background of its own is transparent otherwise). @param {string} svg @param {number} size @param {string | null} [back] @returns {Promise<Blob>} */
export async function pngOfSvg(svg, size, back = null) {
  const blob = new Blob([svg], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
    const context = canvas.getContext('2d')
    if (context && back) { context.fillStyle = back; context.fillRect(0, 0, size, size) }
    context?.drawImage(image, 0, 0, size, size)
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG failed')), 'image/png'))
  } finally { URL.revokeObjectURL(url) }
}

/** The drawing as a PNG blob at its pixel size. @param {import('../../src/adapter/types.js').Drawing} drawing @param {ExportSettings} s @returns {Promise<Blob>} */
export const pngOf = (drawing, s) => pngOfSvg(svgOf(drawing, s), s.size)

/** The scoped drawing as a PNG blob at its pixel size. @param {import('../../src/document/index.js').ScopeTree} scopes @param {ExportSettings} s @param {number[][]} [slots] @param {{ text: string, box: number[], flip?: [boolean, boolean], cut?: boolean, restored?: boolean }[]} [emoji] @param {string} [cut] @param {number | null} [cutLeaf] @returns {Promise<Blob>} */
export const scopedPngOf = (scopes, s, slots = [], emoji = [], cut = '', cutLeaf = null) => pngOfSvg(scopedSvgOf(scopes, s, s.size, slots, emoji, cut, cutLeaf), s.size)

/**
 * The drawing as a TrueType (`.ttf`) font blob.
 * @param {import('../../src/adapter/types.js').Drawing} drawing
 * @param {ExportSettings} s
 * @returns {Blob}
 */
export function ttfOf(drawing, s) {
  const codePoint = parseCodePoint(s.codePoint) ?? DEFAULT_CODE_POINT
  const svg = drawingSvg(drawing, { background: null, ink: '#000000', padding: 0, size: 1000, placeholders: false })
  const unsupported = ttfUnsupportedReason(svg)
  if (unsupported) throw new Error(`TTF export does not support ${unsupported} outlines`)
  const contours = contoursFromSvg(svg)
  if (!contours.length) throw new Error('TTF export has no outline contours')
  return new Blob([buildTtf({ contours, codePoint, familyName: s.fontName })], { type: 'font/ttf' })
}

/**
 * The scoped drawing as a TrueType (`.ttf`) font blob.
 * @param {import('../../src/document/index.js').ScopeTree} scopes
 * @param {ExportSettings} s
 * @param {number[][]} [slots]
 * @param {{ text: string, box: number[], flip?: [boolean, boolean], cut?: boolean, restored?: boolean }[]} [emoji]
 * @param {string} [cut]
 * @param {number | null} [cutLeaf]
 * @returns {Blob}
 */
export function scopedTtfOf(scopes, s, slots = [], emoji = [], cut = '', cutLeaf = null) {
  const codePoint = parseCodePoint(s.codePoint) ?? DEFAULT_CODE_POINT
  const svg = scopesSvg(scopes, { background: null, ink: '#000000', padding: 0, size: 1000, slots: [], emoji, cut, cutLeaf })
  const unsupported = ttfUnsupportedReason(svg)
  if (unsupported) throw new Error(`TTF export does not support ${unsupported} outlines`)
  const contours = contoursFromSvg(svg)
  if (!contours.length) throw new Error('TTF export has no outline contours')
  return new Blob([buildTtf({ contours, codePoint, familyName: s.fontName })], { type: 'font/ttf' })
}
