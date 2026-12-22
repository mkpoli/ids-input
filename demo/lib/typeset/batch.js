// @ts-check
// Chunked, resumable, streaming font builder for typeset passages.
// Large batches (48,000+ glyphs) execute in bounded chunks with event-loop yields, streaming
// status updates, and persistent glyph checkpoints so interrupted or paused runs resume without
// repeating completed work or rebuilding the full TTF on every tick.
import { buildFont } from '../ttf.js'
import { createIndexedDbCheckpointStore } from './checkpoint.js'
import { DRAWN, FACE_FONTS, noticeOf } from './faces.js'
import { assignPua, encoded, pieces } from './text.js'

/** @typedef {import('./faces.js').Face} Face */
/** @typedef {{ contours: import('../ttf.js').TtfContour[], advance: number, turned?: boolean }} Glyph */
/** @typedef {{ source: string, face: Face, vertical: boolean, bytes: Uint8Array, text: string, pua: Map<string, number>, glyphs: Map<number, import('../ttf.js').FontGlyph>, missing: string[], failed: Map<string, string>, pending: number }} PassageFont */
/** @typedef {{ phase: 'fonts' | 'drawing' | 'assembling', done: number, total: number, cached: number, failed: number }} BatchStatus */
/** @typedef {import('./checkpoint.js').GlyphCheckpointStore<Glyph | string>} GlyphCheckpointStore */

export const FAMILY = 'IDS Typeset'
/** Default number of glyphs drawn per chunk before checkpointing and yielding. */
export const DEFAULT_CHUNK_SIZE = 32
/** Default number of characters requested from the font worker per chunk. */
export const DEFAULT_FONT_CHUNK_SIZE = 256
/** Above this many drawn glyphs, skip intermediate O(N^2) TTF reassembly and stream status only. */
export const DEFAULT_PREVIEW_LIMIT = 500
/** Number of checkpoint keys fetched per IndexedDB transaction. */
const CHECKPOINT_READ_CHUNK = 1024

/** Default macrotask yield between chunks so long batch runs never block or time out the UI thread. */
const defaultYield = () => new Promise(resolve => setTimeout(resolve, 0))

/**
 * Create a chunked, resumable passage font builder.
 * @param {{
 *   draw: (face: Face, item: string, options?: { signal?: AbortSignal }) => Promise<Glyph | string>,
 *   fetchFontGlyphs: (urls: string[], texts: string[], vertical: boolean) => Promise<Record<string, Glyph | null>>,
 *   checkpoint?: GlyphCheckpointStore | null,
 *   chunkSize?: number,
 *   fontChunkSize?: number,
 *   previewLimit?: number,
 *   yieldChunk?: () => Promise<void>,
 * }} options
 */
export function createPassageFontBuilder({
  draw,
  fetchFontGlyphs,
  checkpoint = createIndexedDbCheckpointStore(),
  chunkSize = DEFAULT_CHUNK_SIZE,
  fontChunkSize = DEFAULT_FONT_CHUNK_SIZE,
  previewLimit = DEFAULT_PREVIEW_LIMIT,
  yieldChunk = defaultYield,
}) {
  const safeChunkSize = Math.max(1, Math.floor(chunkSize))
  const safeFontChunkSize = Math.max(1, Math.floor(fontChunkSize))

  /** Glyphs from the face fonts, by face, direction and character; null where none has it. @type {Map<string, Glyph | null>} */
  const fromFonts = new Map()
  /** Drawn glyphs by face and character or description, or why none was drawn. @type {Map<string, Glyph | string>} */
  const drawn = new Map()
  /** @type {Map<string, number>} */
  let kept = new Map()

  /**
   * Build the passage's font in chunks with streaming status updates and persistent checkpoints.
   * @param {string} text
   * @param {{
   *   face: Face,
   *   vertical: boolean,
   *   signal?: AbortSignal,
   *   progress?: (font: PassageFont) => void,
   *   onStatus?: (status: BatchStatus) => void,
   * }} options
   * @returns {Promise<PassageFont>}
   */
  async function build(text, { face, vertical, signal, progress, onStatus }) {
    const list = pieces(text)
    const pua = kept = assignPua(list, kept)
    const { fonts, drawn: drawsFirst } = FACE_FONTS[face]
    // Line breaks and tabs are the layout's; spaces are glyphs of the font.
    const chars = [...new Set(list.filter(piece => !piece.description && !/^[\n\r\t]$/.test(piece.text)).map(piece => piece.text))]
    const descriptions = list.filter(piece => piece.description).map(piece => piece.text)
    const descriptionSet = new Set(descriptions)
    const fontKey = (/** @type {string} */ char) => `${face}\0${vertical ? 'v' : 'h'}\0${char}`
    const drawKey = (/** @type {string} */ char) => `${face}\0${char}`
    // Ideographs a drawn face takes from the export, and everything from the fonts otherwise.
    const fromExport = (/** @type {string} */ char) => drawsFirst && DRAWN.test(char) && !fromFonts.get(fontKey(char))?.turned

    // In vertical lines a drawn face still takes the fonts' vertical forms of kana and punctuation.
    const asking = chars.filter(char => (vertical || !fromExport(char)) && !fromFonts.has(fontKey(char)))
    if (asking.length) {
      for (let start = 0; start < asking.length; start += safeFontChunkSize) {
        signal?.throwIfAborted()
        const chunk = asking.slice(start, start + safeFontChunkSize)
        const glyphs = await fetchFontGlyphs(fonts, chunk, vertical)
        for (const char of chunk) fromFonts.set(fontKey(char), glyphs[char] ?? null)
        onStatus?.({ phase: 'fonts', done: Math.min(start + chunk.length, asking.length), total: asking.length, cached: 0, failed: 0 })
        if (start + safeFontChunkSize < asking.length) await yieldChunk()
      }
    }
    signal?.throwIfAborted()

    /** Encoded characters drawn by the export: the drawn faces' ideographs, and ideographs the fonts lack. */
    const uniqueToDraw = [...new Set([
      ...descriptions,
      ...chars.filter(char => DRAWN.test(char) && (fromExport(char) || !fromFonts.get(fontKey(char)))),
    ])]

    // Hydrate previously completed glyphs from the persistent checkpoint store so resumed runs skip
    // already-drawn work immediately.
    let cached = 0
    const missingFromMemory = uniqueToDraw.filter(item => {
      if (drawn.has(drawKey(item))) { cached++; return false }
      return true
    })
    if (checkpoint && missingFromMemory.length) {
      for (let start = 0; start < missingFromMemory.length; start += CHECKPOINT_READ_CHUNK) {
        signal?.throwIfAborted()
        const slice = missingFromMemory.slice(start, start + CHECKPOINT_READ_CHUNK)
        const keys = slice.map(drawKey)
        try {
          const restored = await checkpoint.getMany(keys)
          for (const [key, value] of restored) {
            if (!drawn.has(key)) { drawn.set(key, value); cached++ }
          }
        } catch { /* Checkpoint reads are best-effort. */ }
      }
    }
    signal?.throwIfAborted()

    /** Why a drawing failed in this build: the composer or the network may answer the next one. @type {Map<string, string>} */
    const thrown = new Map()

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
        if (!descriptionSet.has(description)) continue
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

    const remaining = uniqueToDraw.filter(item => !drawn.has(drawKey(item)))
    const total = uniqueToDraw.length
    let done = total - remaining.length
    const allowLivePreview = Boolean(progress) && total <= previewLimit
    let lastPreview = 0

    if (total > 0) {
      onStatus?.({ phase: 'drawing', done, total, cached, failed: 0 })
    }

    for (let start = 0; start < remaining.length; start += safeChunkSize) {
      signal?.throwIfAborted()
      const chunk = remaining.slice(start, start + safeChunkSize)
      /** @type {[string, Glyph | string][]} */
      const checkpointBatch = []
      for (const item of chunk) {
        signal?.throwIfAborted()
        if (allowLivePreview && performance.now() - lastPreview > 250) {
          progress?.(assemble())
          lastPreview = performance.now()
        }
        const key = drawKey(item)
        for (let attempt = 0; attempt < 2 && !drawn.has(key); attempt++) {
          try {
            const value = await draw(face, item, { signal })
            drawn.set(key, value)
            checkpointBatch.push([key, value])
            thrown.delete(item)
          } catch (error) {
            signal?.throwIfAborted()
            thrown.set(item, /** @type {Error} */ (error).message)
          }
        }
        done++
      }
      if (checkpoint && checkpointBatch.length) {
        try { await checkpoint.setMany(checkpointBatch) } catch { /* Best-effort checkpoint write. */ }
      }
      onStatus?.({ phase: 'drawing', done, total, cached, failed: thrown.size })
      if (start + safeChunkSize < remaining.length) await yieldChunk()
    }

    signal?.throwIfAborted()
    onStatus?.({ phase: 'assembling', done: total, total, cached, failed: thrown.size })
    return assemble()
  }

  /** Clear any persisted glyph checkpoints. */
  async function clearCheckpoint() {
    await checkpoint?.clear?.()
  }

  return { build, clearCheckpoint }
}
