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
 * The outline a font draws for `text`, one character with any marks or selector, laid out with the
 * font's own substitutions and mark positions: its vertical form when `vertical`, or null when the
 * font lacks any of it. `turned` says the vertical form differs from the horizontal one.
 * @param {{ font: any, scale: number, dy: number }} source @param {string} text @param {boolean} vertical
 */
function glyphOf({ font, scale, dy }, text, vertical) {
  // The marks may be missing on their own: fontkit composes them with the letter where the font has the whole.
  if (!font.hasGlyphForCodePoint(text.codePointAt(0))) return null
  const plain = font.layout(text, [])
  if (!plain.glyphs.length || plain.glyphs.some((/** @type {any} */ glyph) => glyph.id === 0)) return null
  const turned = vertical && UPRIGHT.test(text) ? verticalRun(font, text, plain) : null
  const run = turned ?? plain
  /** @type {{ command: string, args: number[] }[]} */
  const commands = []
  let x = 0
  run.glyphs.forEach((/** @type {any} */ glyph, /** @type {number} */ i) => {
    const at = run.positions[i]
    for (const { command, args } of glyph.path.commands) {
      commands.push({ command, args: args.map((/** @type {number} */ value, /** @type {number} */ j) => j % 2 ? value + dy + at.yOffset : value + x + at.xOffset) })
    }
    x += at.xAdvance
  })
  return { contours: contoursFromCommands(commands, { scale }), advance: Math.round(x * scale), turned: Boolean(turned) }
}

/** Characters that stand upright in vertical lines; Latin, Greek, Cyrillic and ASCII lie on their side in a font's `vrt2`. */
const UPRIGHT = /^[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{ASCII}]/u

/** Vertical presentation forms of the punctuation a font may give no `vert` substitution for. */
const PRESENTATION = new Map(Object.entries({
  '，': '︐', '、': '︑', '。': '︒', '：': '︓', '；': '︔', '！': '︕', '？': '︖', '〖': '︗', '〗': '︘', '…': '︙',
  '‥': '︰', '—': '︱', '–': '︲', '（': '︵', '）': '︶', '｛': '︷', '｝': '︸', '〔': '︹', '〕': '︺', '【': '︻', '】': '︼',
  '《': '︽', '》': '︾', '〈': '︿', '〉': '﹀', '「': '﹁', '」': '﹂', '『': '﹃', '』': '﹄', '［': '﹇', '］': '﹈',
}))

/** The ids of a run's glyphs. @param {any} run */
const idsOf = run => run.glyphs.map((/** @type {any} */ glyph) => glyph.id).join(' ')

/**
 * The run a font sets `text` with in vertical lines: its `vert` substitution under the scripts CJK
 * fonts register it for, or the vertical presentation form it draws; null when neither differs.
 * @param {any} font @param {string} text @param {any} plain
 */
function verticalRun(font, text, plain) {
  for (const script of ['hani', 'kana', 'DFLT']) {
    const turned = font.layout(text, ['vert'], script)
    if (turned.glyphs.every((/** @type {any} */ glyph) => glyph.id !== 0) && idsOf(turned) !== idsOf(plain)) return turned
  }
  const form = PRESENTATION.get(text)
  return form && font.hasGlyphForCodePoint(form.codePointAt(0)) ? font.layout(form, []) : null
}

self.onmessage = async (/** @type {MessageEvent<{ id: number, urls: string[], texts: string[], vertical: boolean }>} */ event) => {
  const { id, urls, texts, vertical } = event.data
  try {
    const sources = []
    for (const url of urls) sources.push(await open(url))
    /** @type {Record<string, { contours: import('../ttf.js').TtfContour[], advance: number, turned: boolean } | null>} */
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
