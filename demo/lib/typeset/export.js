// The set page as files: an SVG of the passage font's outlines at the places the browser laid each
// character, a PNG of that SVG, and downloads.

/** @typedef {import('../ttf.js').FontGlyph} FontGlyph */

/** A glyph's contours (font units, y up) as SVG path data. @param {import('../ttf.js').TtfContour[]} contours */
export function contoursPath(contours) {
  const parts = []
  for (const contour of contours) {
    if (contour.length < 2) continue
    // Start on an on-curve point; a contour of only off-curve points starts between its first two.
    const start = contour.findIndex(point => point.on)
    const points = start < 0 ? contour : [...contour.slice(start), ...contour.slice(0, start)]
    const first = start < 0 ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2, on: true } : points[0]
    const path = [`M${first.x} ${first.y}`]
    const rest = start < 0 ? [...points.slice(1), points[0], first] : [...points.slice(1), first]
    for (let i = 0; i < rest.length; i++) {
      const point = rest[i]
      if (point.on) { path.push(`L${point.x} ${point.y}`); continue }
      const next = rest[i + 1] ?? first
      const end = next.on ? next : { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 }
      path.push(`Q${point.x} ${point.y} ${end.x} ${end.y}`)
      if (next.on) i++
    }
    parts.push(`${path.join('')}Z`)
  }
  return parts.join('')
}

/** @param {string} text */
const escapeXml = text => text.replace(/[&<>"]/g, char => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[char]};`)

/**
 * The page as an SVG: each character the passage font draws as its outline where the browser set
 * it, any other as text in the page's fonts.
 * @param {HTMLElement} sheet the element the passage is set in, its text one node
 * @param {{ glyphs: Map<number, FontGlyph>, size: number, ink: string, paper: string | null, vertical: boolean, ascent?: number, fallback: string }} options
 * @returns {{ svg: string, width: number, height: number }}
 */
export function sheetSvg(sheet, { glyphs, size, ink, paper, vertical, ascent = 880, fallback }) {
  const box = sheet.getBoundingClientRect()
  const width = Math.ceil(box.width), height = Math.ceil(box.height)
  const scale = size / 1000
  /** @type {Map<number, string>} */
  const defs = new Map()
  const body = []
  const range = document.createRange()
  const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue ?? ''
    for (let at = 0; at < text.length;) {
      const codePoint = /** @type {number} */ (text.codePointAt(at))
      const length = codePoint > 0xffff ? 2 : 1
      range.setStart(node, at)
      range.setEnd(node, at + length)
      at += length
      if (/\s/u.test(String.fromCodePoint(codePoint))) continue
      const rect = [...range.getClientRects()].find(r => r.width > 0 && r.height > 0)
      if (!rect) continue
      const x0 = rect.left - box.left, y0 = rect.top - box.top
      const glyph = glyphs.get(codePoint)
      if (glyph) {
        if (!glyph.contours.length) continue
        if (!defs.has(codePoint)) defs.set(codePoint, contoursPath(glyph.contours))
        const advance = (glyph.advance ?? 1000) * scale
        const x = vertical ? x0 + (rect.width - advance) / 2 : x0
        const y = y0 + ascent * scale
        body.push(`<use href="#g${codePoint.toString(16)}" transform="translate(${round(x)} ${round(y)}) scale(${round(scale, 5)} ${round(-scale, 5)})"/>`)
      } else {
        body.push(`<text x="${round(x0 + rect.width / 2)}" y="${round(y0 + rect.height / 2)}" text-anchor="middle" dominant-baseline="central">${escapeXml(String.fromCodePoint(codePoint))}</text>`)
      }
    }
  }
  const back = paper ? `<rect width="${width}" height="${height}" fill="${paper}"/>` : ''
  const shapes = [...defs].map(([codePoint, d]) => `<path id="g${codePoint.toString(16)}" d="${d}"/>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`
    + `${back}<defs>${shapes}</defs><g fill="${ink}" font-family="${escapeXml(fallback)}" font-size="${size}">${body.join('')}</g></svg>`
  return { svg, width, height }
}

/** @param {number} value @param {number} [places] */
const round = (value, places = 2) => Number(value.toFixed(places))

/** An SVG as a PNG at `scale` times its size. @param {string} svg @param {number} width @param {number} height @param {number} scale @returns {Promise<Blob>} */
export async function pngOf(svg, width, height, scale) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(width * scale), height: Math.round(height * scale) })
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG failed')), 'image/png'))
  } finally { URL.revokeObjectURL(url) }
}

/** Offers `blob` as a download named `name`. @param {Blob} blob @param {string} name */
export function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
