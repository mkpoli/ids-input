// The font a passage is set in, made in the browser: its encoded characters from the face's own
// font, its descriptions drawn by the composer in the same face and written in the Private Use
// Area. The page, the Typst view and the downloads all use this one font.
import { composerPreview } from '@han-compose/composer'
import engineOutlines from 'ids-engine-outlines'
import { drawingSvg } from '../../../src/core/index.js'
import { COMPOSER_BASES, readFrom } from '../composer.js'
import { buildFont, contoursFromSvg, ttfUnsupportedReason } from '../ttf.js'
import { DRAWN, FACE_FONTS, noticeOf } from './faces.js'
import { assignPua, encoded, pieces } from './text.js'

/** @typedef {import('./faces.js').Face} Face */
/** @typedef {{ contours: import('../ttf.js').TtfContour[], advance: number, turned?: boolean }} Glyph */
/** @typedef {{ source: string, face: Face, vertical: boolean, bytes: Uint8Array, text: string, pua: Map<string, number>, glyphs: Map<number, import('../ttf.js').FontGlyph>, missing: string[], failed: Map<string, string>, pending: number }} PassageFont */

export const FAMILY = 'IDS Typeset'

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
 */
export function createPassageFonts() {
  /** Glyphs from the face fonts, by face, direction and character; null where none has it. @type {Map<string, Glyph | null>} */
  const fromFonts = new Map()
  /** Drawn glyphs by face and character or description, or why none was drawn. @type {Map<string, Glyph | string>} */
  const drawn = new Map()
  /** @type {Map<string, number>} */
  let kept = new Map()

  /**
   * The passage's font: built at once from the glyphs known, then again as `progress` each time more
   * are drawn, until every one is.
   * @param {string} text
   * @param {{ face: Face, vertical: boolean, signal?: AbortSignal, progress?: (font: PassageFont) => void }} options
   * @returns {Promise<PassageFont>}
   */
  async function build(text, { face, vertical, signal, progress }) {
    const list = pieces(text)
    const pua = kept = assignPua(list, kept)
    const { fonts, drawn: drawsFirst } = FACE_FONTS[face]
    // Line breaks and tabs are the layout's; spaces are glyphs of the font.
    const chars = [...new Set(list.filter(piece => !piece.description && !/^[\n\r\t]$/.test(piece.text)).map(piece => piece.text))]
    const descriptions = list.filter(piece => piece.description).map(piece => piece.text)
    const fontKey = (/** @type {string} */ char) => `${face}\0${vertical ? 'v' : 'h'}\0${char}`
    const drawKey = (/** @type {string} */ char) => `${face}\0${char}`
    // Ideographs a drawn face takes from the export, and everything from the fonts otherwise.
    const fromExport = (/** @type {string} */ char) => drawsFirst && DRAWN.test(char) && !fromFonts.get(fontKey(char))?.turned

    // In vertical lines a drawn face still takes the fonts' vertical forms of kana and punctuation.
    const asking = chars.filter(char => (vertical || !fromExport(char)) && !fromFonts.has(fontKey(char)))
    if (asking.length) {
      const glyphs = await fontGlyphs(fonts, asking, vertical)
      for (const char of asking) fromFonts.set(fontKey(char), glyphs[char] ?? null)
    }
    signal?.throwIfAborted()

    /** Encoded characters drawn by the export: the drawn faces' ideographs, and ideographs the fonts lack. */
    const toDraw = [
      ...descriptions,
      ...chars.filter(char => DRAWN.test(char) && (fromExport(char) || !fromFonts.get(fontKey(char)))),
    ]

    const assemble = () => {
      /** @type {import('../ttf.js').FontGlyph[]} */
      const glyphs = []
      /** @type {string[]} */
      const missing = []
      /** @type {Map<string, string>} */
      const failed = new Map()
      let pending = 0
      // A character with marks or a selector is written at a code point of its own, as a description is.
      const codeOf = (/** @type {string} */ char) => pua.get(char) ?? /** @type {number} */ (char.codePointAt(0))
      for (const char of chars) {
        const own = fromExport(char) ? null : fromFonts.get(fontKey(char))
        const made = own ?? (DRAWN.test(char) ? drawn.get(drawKey(char)) ?? thrown.get(char) : undefined)
        if (made && typeof made === 'object') glyphs.push({ codePoint: codeOf(char), contours: made.contours, advance: made.advance })
        else if (made === undefined && DRAWN.test(char)) pending++
        else missing.push(char)
      }
      for (const [description, codePoint] of pua) {
        if (!descriptions.includes(description)) continue
        const made = drawn.get(drawKey(description)) ?? thrown.get(description)
        if (made && typeof made === 'object') glyphs.push({ codePoint, contours: made.contours, advance: made.advance })
        else if (made === undefined) pending++
        else failed.set(description, made)
      }
      const byCode = new Map(glyphs.map(glyph => [glyph.codePoint, glyph]))
      return {
        source: text, face, vertical,
        bytes: buildFont({ glyphs, familyName: FAMILY, ...noticeOf(face) }),
        // What the font does not draw yet stays as written, for the page's fallback fonts.
        text: encoded(list, pua, codePoint => byCode.has(codePoint)),
        pua, glyphs: byCode, missing, failed, pending,
      }
    }

    /** Why a drawing failed in this build: the composer or the network may answer the next one. @type {Map<string, string>} */
    const thrown = new Map()
    let last = 0
    for (const item of new Set(toDraw)) {
      if (drawn.has(drawKey(item))) continue
      // A build that has been replaced sends no more requests.
      signal?.throwIfAborted()
      if (progress && performance.now() - last > 250) { progress(assemble()); last = performance.now() }
      for (let attempt = 0; attempt < 2 && !drawn.has(drawKey(item)); attempt++) {
        try {
          drawn.set(drawKey(item), drawnGlyph(await drawIn(face, item, { signal })))
          thrown.delete(item)
        } catch (error) {
          signal?.throwIfAborted()
          thrown.set(item, /** @type {Error} */ (error).message)
        }
      }
    }
    return assemble()
  }

  return { build }
}
