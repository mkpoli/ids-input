// Reads glyphs from a face's text fonts for the passage's font, off the page's thread: a 15 MB WOFF2
// takes a second to unpack. Each font's ideographic em box is moved onto the passage font's, 880
// units above the baseline and 120 below, so its glyphs sit where the drawn ones do.
import * as fontkit from 'fontkit/core'
import { WOFF2Font } from 'fontkit/formats/WOFF2Font'
import { TTFFont } from 'fontkit/formats/TTFFont'
import { contoursFromCommands } from '../ttf.js'

fontkit.registerFormat(WOFF2Font)
fontkit.registerFormat(TTFFont)

const EM = 1000
/** Where the middle of the em box stands above the baseline in the passage font. */
const MIDDLE = 380
/** Characters whose ink is centred in the ideographic em box. */
const CENTRED = ['國', '口', '田']

/** @type {Map<string, Promise<{ font: any, scale: number, dy: number }>>} */
const fonts = new Map()

/** @param {string} url */
function open(url) {
  let entry = fonts.get(url)
  if (!entry) {
    entry = fetch(url).then(response => {
      if (!response.ok) throw new Error(`${response.status} ${url}`)
      return response.arrayBuffer()
    }).then(buffer => {
      const font = /** @type {any} */ (fontkit.create(new Uint8Array(buffer)))
      const scale = EM / font.unitsPerEm
      const reference = CENTRED.map(char => font.hasGlyphForCodePoint(char.codePointAt(0)) ? font.glyphForCodePoint(char.codePointAt(0)) : null).find(Boolean)
      const box = reference?.bbox
      const middle = box && Number.isFinite(box.minY) && box.maxY > box.minY
        ? (box.minY + box.maxY) / 2
        : (font.ascent + font.descent) / 2
      return { font, scale, dy: MIDDLE / scale - middle }
    })
    entry.catch(() => fonts.delete(url))
    fonts.set(url, entry)
  }
  return entry
}

/**
 * The glyph a font draws for `text`, its vertical form when `vertical`, or null when it draws none.
 * @param {{ font: any, scale: number, dy: number }} source @param {string} text @param {boolean} vertical
 */
function glyphOf({ font, scale, dy }, text, vertical) {
  const first = /** @type {number} */ (text.codePointAt(0))
  if (!font.hasGlyphForCodePoint(first)) return null
  const glyph = vertical ? verticalGlyph(font, text) : single(font.layout(text, []))
  if (!glyph) return null
  const commands = glyph.path.commands.map((/** @type {{ command: string, args: number[] }} */ { command, args }) => ({
    command,
    args: args.map((value, i) => i % 2 ? value + dy : value),
  }))
  return { contours: contoursFromCommands(commands, { scale }), advance: Math.round(glyph.advanceWidth * scale) }
}

/** The one glyph of a run, or null. @param {any} run */
const single = run => run.glyphs.length === 1 && run.glyphs[0].id !== 0 ? run.glyphs[0] : null

/** Vertical presentation forms of the punctuation a font may give no `vert` substitution for. */
const PRESENTATION = new Map(Object.entries({
  '，': '︐', '、': '︑', '。': '︒', '：': '︓', '；': '︔', '！': '︕', '？': '︖', '〖': '︗', '〗': '︘', '…': '︙',
  '‥': '︰', '—': '︱', '–': '︲', '（': '︵', '）': '︶', '｛': '︷', '｝': '︸', '〔': '︹', '〕': '︺', '【': '︻', '】': '︼',
  '《': '︽', '》': '︾', '〈': '︿', '〉': '﹀', '「': '﹁', '」': '﹂', '『': '﹃', '』': '﹄', '［': '﹇', '］': '﹈',
}))

/**
 * The glyph a font sets `text` with in vertical lines: its `vert` substitution under the scripts
 * CJK fonts register it for, or the vertical presentation form it draws.
 * @param {any} font @param {string} text
 */
function verticalGlyph(font, text) {
  const plain = single(font.layout(text, []))
  for (const script of ['hani', 'kana', 'DFLT']) {
    const turned = single(font.layout(text, ['vert', 'vrt2'], script))
    if (turned && turned.id !== plain?.id) return turned
  }
  const form = PRESENTATION.get(text)
  const presented = form && font.hasGlyphForCodePoint(form.codePointAt(0)) ? single(font.layout(form, [])) : null
  return presented ?? plain
}

self.onmessage = async (/** @type {MessageEvent<{ id: number, urls: string[], texts: string[], vertical: boolean }>} */ event) => {
  const { id, urls, texts, vertical } = event.data
  try {
    const sources = []
    for (const url of urls) sources.push(await open(url))
    /** @type {Record<string, { contours: import('../ttf.js').TtfContour[], advance: number } | null>} */
    const glyphs = {}
    for (const text of texts) {
      glyphs[text] = null
      for (const source of sources) {
        const glyph = glyphOf(source, text, vertical)
        if (glyph) { glyphs[text] = glyph; break }
      }
    }
    self.postMessage({ id, glyphs })
  } catch (error) {
    self.postMessage({ id, error: /** @type {Error} */ (error).message })
  }
}
