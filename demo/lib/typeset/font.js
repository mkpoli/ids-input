// The font a passage is set in, made in the browser: its encoded characters from the face's own
// font, its descriptions drawn by the composer in the same face and written in the Private Use
// Area. The page, the Typst view and the downloads all use this one font.
import { composerPreview } from '@han-compose/composer'
import engineOutlines from 'ids-engine-outlines'
import { drawingSvg } from '../../../src/core/index.js'
import { COMPOSER_BASES, readFrom } from '../composer.js'
import { contoursFromSvg, ttfUnsupportedReason } from '../ttf.js'
import { createPassageFontBuilder, FAMILY } from './batch.js'

/** @typedef {import('./faces.js').Face} Face */
/** @typedef {import('./batch.js').Glyph} Glyph */
/** @typedef {import('./batch.js').PassageFont} PassageFont */
/** @typedef {import('./batch.js').BatchStatus} BatchStatus */

export { FAMILY }

/** @type {Map<Face, ReturnType<typeof composerPreview>>} */
const previews = new Map()
/** @param {Face} face */
const previewOf = face => {
  let preview = previews.get(face)
  if (!preview) previews.set(face, preview = composerPreview({ base: readFrom(COMPOSER_BASES[face]), fontStyle: face, loaders: engineOutlines }))
  return preview
}

/** The request the face's composer is answering: it answers one at a time, and a newer request ends the one before. */
let drawing = /** @type {Promise<unknown>} */ (Promise.resolve())

/**
 * The composer's drawing of `text` in `face`, after the requests before it.
 * @param {Face} face @param {string} text @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<any>}
 */
export function drawIn(face, text, { signal } = {}) {
  const next = drawing.then(() => {
    signal?.throwIfAborted()
    return previewOf(face)(text, { signal })
  })
  drawing = next.catch(() => {})
  return next
}

/** The composer's drawing of `text` as an em-square glyph, or the reason it has none. @param {any} drawing @returns {Glyph | string} */
function drawnGlyph(drawing) {
  if (drawing.missing?.length) return drawing.missing.join(' ')
  const svg = drawingSvg(drawing, { background: null, ink: '#000000', padding: 0, size: 1000, placeholders: false })
  const unsupported = ttfUnsupportedReason(svg)
  if (unsupported) return unsupported
  const contours = contoursFromSvg(svg)
  return contours.length ? { contours, advance: 1000 } : 'empty'
}

let worker = /** @type {Worker | null} */ (null)
let asked = 0
/** @type {Map<number, { resolve: (glyphs: Record<string, Glyph | null>) => void, reject: (error: Error) => void }>} */
const waiting = new Map()
/** The face's fonts' glyphs for `texts`. @param {string[]} urls @param {string[]} texts @param {boolean} vertical @returns {Promise<Record<string, Glyph | null>>} */
function fontGlyphs(urls, texts, vertical) {
  if (!worker) {
    worker = new Worker(new URL('./font-worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = event => {
      const { id, glyphs, error } = event.data
      const entry = waiting.get(id)
      waiting.delete(id)
      if (error) entry?.reject(new Error(error))
      else entry?.resolve(glyphs)
    }
    // A worker that cannot start or that fails answers no one: every request waiting on it fails.
    worker.onerror = event => {
      event.preventDefault()
      for (const entry of waiting.values()) entry.reject(new Error(event.message || 'The font worker stopped'))
      waiting.clear()
      worker?.terminate()
      worker = null
    }
  }
  const id = ++asked
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker?.postMessage({ id, urls, texts, vertical })
  })
}

/**
 * Keeps the glyphs a passage has needed, per face and direction, and builds the passage's font.
 * @param {Omit<Parameters<typeof createPassageFontBuilder>[0], 'draw' | 'fetchFontGlyphs'>} [options]
 */
export function createPassageFonts(options = {}) {
  return createPassageFontBuilder({
    draw: async (face, item, drawOptions) => drawnGlyph(await drawIn(face, item, drawOptions)),
    fetchFontGlyphs: fontGlyphs,
    ...options,
  })
}
