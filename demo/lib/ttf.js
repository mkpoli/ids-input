// Pure-JS TrueType (.ttf) font builder for exporting a single composed character.
// Converts SVG path data (M/L/H/V/Q/T/C/S/Z) into a spec-compliant SFNT binary with
// BMP (cmap format 4) and full-Unicode (cmap format 12) mappings.

/** @typedef {{ x: number, y: number, on: boolean }} TtfPoint */
/** @typedef {TtfPoint[]} TtfContour */

export const DEFAULT_CODE_POINT = 0xe000
export const DEFAULT_FONT_NAME = 'IDS Workshop'

/**
 * Parse a user-entered code point (`U+E000`, `E000`, `0xE000`, or a single character)
 * into a scalar value in U+0020..U+10FFFF (excluding surrogates), or null if invalid.
 * @param {string} input
 * @returns {number | null}
 */
export function parseCodePoint(input) {
  const trimmed = (input ?? '').trim()
  if (!trimmed) return null
  const hex = /^(?:u\+|0x)([0-9a-f]{1,6})$/i.exec(trimmed) ?? /^([0-9a-f]{4,6})$/i.exec(trimmed)
  if (hex) {
    const cp = parseInt(hex[1], 16)
    return isValidCodePoint(cp) ? cp : null
  }
  const chars = [...trimmed]
  if (chars.length === 1) {
    const cp = chars[0].codePointAt(0) ?? -1
    return isValidCodePoint(cp) ? cp : null
  }
  return null
}

/** @param {number} cp */
export function isValidCodePoint(cp) {
  return Number.isInteger(cp) && cp >= 0x0020 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)
}

/** @param {number} cp */
export function formatCodePoint(cp) {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`
}

/**
 * Approximate a cubic Bezier (p0, c1, c2, p3) by quadratic Bezier segments via uniform
 * midpoint subdivision into `steps` quadratic curves.
 * @param {number} x0 @param {number} y0
 * @param {number} x1 @param {number} y1
 * @param {number} x2 @param {number} y2
 * @param {number} x3 @param {number} y3
 * @param {number} [steps]
 * @returns {TtfPoint[]}
 */
function cubicToQuadPoints(x0, y0, x1, y1, x2, y2, x3, y3, steps = 4) {
  /** @type {TtfPoint[]} */
  const out = []
  /** @param {number} t */
  const evalCubic = t => {
    const u = 1 - t
    const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3
    const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3
    return { x, y }
  }
  /** @param {number} t */
  const derivCubic = t => {
    const u = 1 - t
    const dx = 3 * u * u * (x1 - x0) + 6 * u * t * (x2 - x1) + 3 * t * t * (x3 - x2)
    const dy = 3 * u * u * (y1 - y0) + 6 * u * t * (y2 - y1) + 3 * t * t * (y3 - y2)
    return { dx, dy }
  }
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps
    const t1 = (i + 1) / steps
    const dt = t1 - t0
    const a = evalCubic(t0)
    const b = evalCubic(t1)
    const da = derivCubic(t0)
    const db = derivCubic(t1)
    // Hermite midpoint quadratic control point from endpoint tangents.
    const cx = (a.x + (da.dx * dt) / 3 + b.x - (db.dx * dt) / 3) * 0.5
    const cy = (a.y + (da.dy * dt) / 3 + b.y - (db.dy * dt) / 3) * 0.5
    // Quadratic control derived from midpoint M(0.5) = 0.25*a + 0.5*c + 0.25*b:
    const mid = evalCubic((t0 + t1) * 0.5)
    const qx = 2 * mid.x - 0.5 * (a.x + b.x)
    const qy = 2 * mid.y - 0.5 * (a.y + b.y)
    out.push({ x: Number.isFinite(qx) ? qx : cx, y: Number.isFinite(qy) ? qy : cy, on: false })
    out.push({ x: b.x, y: b.y, on: true })
  }
  return out
}

/**
 * Parse a single SVG `d` path string into TrueType contours (y-flipped to font units).
 * @param {string} d
 * @param {{ scale?: number, dx?: number, dy?: number, ascent?: number }} [opts]
 * @returns {TtfContour[]}
 */
export function contoursFromPath(d, { scale = 1, dx = 0, dy = 0, ascent = 880 } = {}) {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g)
  if (!tokens) return []

  /** @param {number} x @param {number} y @param {boolean} on */
  const pt = (x, y, on) => ({
    x: Math.round((x + dx) * scale),
    y: Math.round(ascent - (y + dy) * scale),
    on,
  })

  /** @type {TtfContour[]} */
  const contours = []
  /** @type {TtfContour} */
  let current = []
  let idx = 0
  let cmd = ''
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  let lastCtrlX = 0
  let lastCtrlY = 0
  let lastCmd = ''

  const nextNum = () => Number(tokens[idx++])
  const hasNum = () => idx < tokens.length && !/^[a-zA-Z]$/.test(tokens[idx])

  const finish = () => {
    if (current.length >= 2) {
      const first = current[0]
      const last = current[current.length - 1]
      if (first.on && last.on && first.x === last.x && first.y === last.y) current.pop()
      if (current.length >= 3) contours.push(current)
    }
    current = []
  }

  while (idx < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[idx])) {
      cmd = tokens[idx++]
    }
    const rel = cmd === cmd.toLowerCase()
    const upper = cmd.toUpperCase()

    if (upper === 'Z') {
      finish()
      cx = sx
      cy = sy
      lastCmd = upper
      continue
    }

    if (upper === 'M') {
      finish()
      const x = nextNum() + (rel ? cx : 0)
      const y = nextNum() + (rel ? cy : 0)
      cx = sx = x
      cy = sy = y
      current.push(pt(cx, cy, true))
      cmd = rel ? 'l' : 'L'
      lastCmd = 'M'
      continue
    }

    if (upper === 'L') {
      while (hasNum()) {
        cx = nextNum() + (rel ? cx : 0)
        cy = nextNum() + (rel ? cy : 0)
        current.push(pt(cx, cy, true))
      }
      lastCmd = 'L'
      continue
    }

    if (upper === 'H') {
      while (hasNum()) {
        cx = nextNum() + (rel ? cx : 0)
        current.push(pt(cx, cy, true))
      }
      lastCmd = 'H'
      continue
    }

    if (upper === 'V') {
      while (hasNum()) {
        cy = nextNum() + (rel ? cy : 0)
        current.push(pt(cx, cy, true))
      }
      lastCmd = 'V'
      continue
    }

    if (upper === 'Q') {
      while (hasNum()) {
        const qx = nextNum() + (rel ? cx : 0)
        const qy = nextNum() + (rel ? cy : 0)
        const x = nextNum() + (rel ? cx : 0)
        const y = nextNum() + (rel ? cy : 0)
        current.push(pt(qx, qy, false))
        current.push(pt(x, y, true))
        lastCtrlX = qx
        lastCtrlY = qy
        cx = x
        cy = y
      }
      lastCmd = 'Q'
      continue
    }

    if (upper === 'T') {
      while (hasNum()) {
        const qx = lastCmd === 'Q' || lastCmd === 'T' ? 2 * cx - lastCtrlX : cx
        const qy = lastCmd === 'Q' || lastCmd === 'T' ? 2 * cy - lastCtrlY : cy
        const x = nextNum() + (rel ? cx : 0)
        const y = nextNum() + (rel ? cy : 0)
        current.push(pt(qx, qy, false))
        current.push(pt(x, y, true))
        lastCtrlX = qx
        lastCtrlY = qy
        cx = x
        cy = y
        lastCmd = 'T'
      }
      continue
    }

    if (upper === 'C') {
      while (hasNum()) {
        const x1 = nextNum() + (rel ? cx : 0)
        const y1 = nextNum() + (rel ? cy : 0)
        const x2 = nextNum() + (rel ? cx : 0)
        const y2 = nextNum() + (rel ? cy : 0)
        const x = nextNum() + (rel ? cx : 0)
        const y = nextNum() + (rel ? cy : 0)
        for (const p of cubicToQuadPoints(cx, cy, x1, y1, x2, y2, x, y)) {
          current.push(pt(p.x, p.y, p.on))
        }
        lastCtrlX = x2
        lastCtrlY = y2
        cx = x
        cy = y
      }
      lastCmd = 'C'
      continue
    }

    if (upper === 'S') {
      while (hasNum()) {
        const x1 = lastCmd === 'C' || lastCmd === 'S' ? 2 * cx - lastCtrlX : cx
        const y1 = lastCmd === 'C' || lastCmd === 'S' ? 2 * cy - lastCtrlY : cy
        const x2 = nextNum() + (rel ? cx : 0)
        const y2 = nextNum() + (rel ? cy : 0)
        const x = nextNum() + (rel ? cx : 0)
        const y = nextNum() + (rel ? cy : 0)
        for (const p of cubicToQuadPoints(cx, cy, x1, y1, x2, y2, x, y)) {
          current.push(pt(p.x, p.y, p.on))
        }
        lastCtrlX = x2
        lastCtrlY = y2
        cx = x
        cy = y
        lastCmd = 'S'
      }
      continue
    }

    // Skip unsupported commands cleanly rather than hanging.
    while (hasNum()) idx++
  }

  finish()
  return contours
}

/**
 * Turn a font's outline commands (fontkit's `glyph.path.commands`, y up) into contours scaled by
 * `scale` and moved by `dx`.
 * @param {{ command: string, args: number[] }[]} commands
 * @param {{ scale?: number, dx?: number }} [opts]
 * @returns {TtfContour[]}
 */
export function contoursFromCommands(commands, { scale = 1, dx = 0 } = {}) {
  /** @type {TtfContour[]} */
  const contours = []
  /** @type {TtfContour} */
  let current = []
  let cx = 0, cy = 0
  /** @param {number} x @param {number} y @param {boolean} on */
  const pt = (x, y, on) => ({ x: Math.round((x + dx) * scale), y: Math.round(y * scale), on })
  const finish = () => {
    const first = current[0], last = current.at(-1)
    if (first && last && current.length > 1 && first.on && last.on && first.x === last.x && first.y === last.y) current.pop()
    if (current.length >= 3) contours.push(current)
    current = []
  }
  for (const { command, args } of commands) {
    if (command === 'moveTo') {
      finish()
      ;[cx, cy] = args
      current.push(pt(cx, cy, true))
    } else if (command === 'lineTo') {
      ;[cx, cy] = args
      current.push(pt(cx, cy, true))
    } else if (command === 'quadraticCurveTo') {
      current.push(pt(args[0], args[1], false))
      ;[cx, cy] = [args[2], args[3]]
      current.push(pt(cx, cy, true))
    } else if (command === 'bezierCurveTo') {
      for (const p of cubicToQuadPoints(cx, cy, args[0], args[1], args[2], args[3], args[4], args[5])) current.push(pt(p.x, p.y, p.on))
      ;[cx, cy] = [args[4], args[5]]
    } else if (command === 'closePath') finish()
  }
  finish()
  return contours
}

/**
 * Check whether an SVG contains constructs that cannot be faithfully represented as a plain
 * monochrome TrueType outline (`<mask>`, `<clipPath>`, or `<text>` such as emoji).
 * @param {string} svg
 * @returns {'mask' | 'clip' | 'text' | null}
 */
export function ttfUnsupportedReason(svg) {
  if (/<mask\b/i.test(svg)) return 'mask'
  for (const m of svg.matchAll(/<clipPath\b[^>]*>([\s\S]*?)<\/clipPath>/gi)) {
    if (/<path\b/i.test(m[1])) return 'clip'
  }
  if (/<text\b/i.test(svg)) return 'text'
  return null
}

/**
 * Extract all filled `<path d="...">` outlines from an exported SVG string into TrueType contours.
 * Strips `<defs>`, `<mask>`, and `<clipPath>` blocks so mask/clip geometry is never treated as ink.
 * Scales from the SVG `viewBox` into a 1000-unit em square (`ascent = 880`, `descent = -120`).
 * @param {string} svg
 * @param {{ upem?: number, ascent?: number }} [opts]
 * @returns {TtfContour[]}
 */
export function contoursFromSvg(svg, { upem = 1000, ascent = 880 } = {}) {
  const vb = /viewBox="([^"]+)"/.exec(svg)
  let dx = 0
  let dy = 0
  let scale = 1
  if (vb) {
    const nums = vb[1].trim().split(/[\s,]+/).map(Number)
    if (nums.length === 4 && nums[2] > 0 && nums[3] > 0) {
      dx = -nums[0]
      dy = -nums[1]
      scale = upem / Math.max(nums[2], nums[3])
    }
  }
  const stripped = svg
    .replace(/<defs\b[\s\S]*?<\/defs>/gi, '')
    .replace(/<mask\b[\s\S]*?<\/mask>/gi, '')
    .replace(/<clipPath\b[\s\S]*?<\/clipPath>/gi, '')
  /** @type {TtfContour[]} */
  const contours = []
  const pathRe = /<path\b([^>]*)\/?>/g
  let match
  while ((match = pathRe.exec(stripped)) !== null) {
    const attrs = match[1]
    if (/\bfill="none"/i.test(attrs)) continue
    if (/\b(?:fill-)?opacity="0(?:\.0+)?"/i.test(attrs)) continue
    const dMatch = /\bd="([^"]+)"/.exec(attrs)
    if (!dMatch) continue
    contours.push(...contoursFromPath(dMatch[1], { scale, dx, dy, ascent }))
  }
  return contours
}

// --- Binary SFNT / TrueType writer ---

class Writer {
  /** @param {number} size */
  constructor(size) {
    this.buf = new Uint8Array(size)
    this.view = new DataView(this.buf.buffer)
    this.pos = 0
  }
  /** @param {number} v */
  u8(v) { this.view.setUint8(this.pos, v & 0xff); this.pos += 1 }
  /** @param {number} v */
  u16(v) { this.view.setUint16(this.pos, v & 0xffff, false); this.pos += 2 }
  /** @param {number} v */
  i16(v) { this.view.setInt16(this.pos, Math.max(-32768, Math.min(32767, Math.round(v))), false); this.pos += 2 }
  /** @param {number} v */
  u32(v) { this.view.setUint32(this.pos, v >>> 0, false); this.pos += 4 }
  /** @param {string} s */
  ascii(s) { for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i)) }
  /** @param {Uint8Array} bytes */
  bytes(bytes) { this.buf.set(bytes, this.pos); this.pos += bytes.length }
}

/** @param {Uint8Array} bytes */
function pad4(bytes) {
  const rem = bytes.length & 3
  if (!rem) return bytes
  const out = new Uint8Array(bytes.length + (4 - rem))
  out.set(bytes)
  return out
}

/** @param {Uint8Array} bytes */
function checksum(bytes) {
  const padded = pad4(bytes)
  const view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength)
  let sum = 0
  for (let i = 0; i < padded.length; i += 4) {
    sum = (sum + view.getUint32(i, false)) >>> 0
  }
  return sum
}

/**
 * Encode one simple TrueType glyph into a `glyf` entry (4-byte padded).
 * @param {TtfContour[]} contours
 * @returns {{ bytes: Uint8Array, xMin: number, yMin: number, xMax: number, yMax: number, nPoints: number, nContours: number }}
 */
function encodeGlyph(contours) {
  if (!contours.length) {
    return { bytes: new Uint8Array(0), xMin: 0, yMin: 0, xMax: 0, yMax: 0, nPoints: 0, nContours: 0 }
  }
  let xMin = Infinity
  let yMin = Infinity
  let xMax = -Infinity
  let yMax = -Infinity
  /** @type {number[]} */
  const endPts = []
  /** @type {TtfPoint[]} */
  const flat = []
  for (const c of contours) {
    for (const p of c) {
      if (p.x < xMin) xMin = p.x
      if (p.y < yMin) yMin = p.y
      if (p.x > xMax) xMax = p.x
      if (p.y > yMax) yMax = p.y
      flat.push(p)
    }
    endPts.push(flat.length - 1)
  }
  const nContours = contours.length
  const nPoints = flat.length
  if (nContours > 32767 || nPoints > 65535) {
    throw new RangeError(`Glyph exceeds TrueType simple-glyph limits (${nContours} contours, ${nPoints} points)`)
  }
  const rawLen = 10 + nContours * 2 + 2 + nPoints + nPoints * 2 + nPoints * 2
  const w = new Writer(rawLen)
  w.i16(nContours)
  w.i16(xMin)
  w.i16(yMin)
  w.i16(xMax)
  w.i16(yMax)
  for (const end of endPts) w.u16(end)
  w.u16(0) // instructionLength
  for (const p of flat) w.u8(p.on ? 0x01 : 0x00)
  let prevX = 0
  for (const p of flat) { w.i16(p.x - prevX); prevX = p.x }
  let prevY = 0
  for (const p of flat) { w.i16(p.y - prevY); prevY = p.y }
  return { bytes: pad4(w.buf), xMin, yMin, xMax, yMax, nPoints, nContours }
}

/** The most runs a format 4 subtable holds beside its closing segment, its length a 16-bit number. */
const FORMAT_4_RUNS = Math.floor((0xffff - 16) / 8) - 1

/**
 * The `cmap` table for `mappings`, sorted by code point: format 4 for the BMP (one segment per run
 * of consecutive code points and glyph IDs) and format 12 for every code point.
 * @param {{ codePoint: number, glyph: number }[]} mappings
 */
function buildCmap(mappings) {
  /** @type {{ start: number, end: number, glyph: number }[]} */
  const runs = []
  for (const { codePoint, glyph } of mappings) {
    const last = runs.at(-1)
    if (last && codePoint === last.end + 1 && glyph === last.glyph + (codePoint - last.start)) last.end = codePoint
    else runs.push({ start: codePoint, end: codePoint, glyph })
  }
  // Format 4 (BMP), closed by the 0xFFFF segment the format requires, so U+FFFF itself is in format 12
  // only. A 16-bit table holds 8188 runs; past that, format 12 maps the rest.
  const bmp = runs.filter(run => run.start < 0xffff).map(run => ({ ...run, end: Math.min(run.end, 0xfffe) })).slice(0, FORMAT_4_RUNS)
  const segCount = bmp.length + 1
  const segCountX2 = segCount * 2
  const entrySelector = Math.floor(Math.log2(segCount))
  const searchRange = 2 * (1 << entrySelector)
  const rangeShift = segCountX2 - searchRange
  const fmt4Len = 16 + segCount * 8
  const f4 = new Writer(fmt4Len)
  f4.u16(4) // format
  f4.u16(fmt4Len)
  f4.u16(0) // language
  f4.u16(segCountX2)
  f4.u16(searchRange)
  f4.u16(entrySelector)
  f4.u16(rangeShift)
  for (const run of bmp) f4.u16(run.end)
  f4.u16(0xffff)
  f4.u16(0) // reservedPad
  for (const run of bmp) f4.u16(run.start)
  f4.u16(0xffff)
  // idDelta (unsigned 16-bit modulo 65536 arithmetic per OpenType spec)
  for (const run of bmp) f4.u16((run.glyph - run.start) & 0xffff)
  f4.u16(1)
  for (let i = 0; i < segCount; i++) f4.u16(0) // idRangeOffset

  // Format 12 (Full Unicode 32-bit)
  const f12 = new Writer(16 + runs.length * 12)
  f12.u16(12)
  f12.u16(0)
  f12.u32(16 + runs.length * 12)
  f12.u32(0)
  f12.u32(runs.length) // numGroups
  for (const run of runs) {
    f12.u32(run.start)
    f12.u32(run.end)
    f12.u32(run.glyph)
  }

  const headerLen = 4 + 4 * 8
  const fmt4Offset = headerLen
  const fmt12Offset = headerLen + f4.buf.length
  const cmap = new Writer(fmt12Offset + f12.buf.length)
  cmap.u16(0) // version
  cmap.u16(4) // numTables
  // Sorted by (platformID, encodingID): (0,3), (0,4), (3,1), (3,10)
  cmap.u16(0); cmap.u16(3); cmap.u32(fmt4Offset)
  cmap.u16(0); cmap.u16(4); cmap.u32(fmt12Offset)
  cmap.u16(3); cmap.u16(1); cmap.u32(fmt4Offset)
  cmap.u16(3); cmap.u16(10); cmap.u32(fmt12Offset)
  cmap.bytes(f4.buf)
  cmap.bytes(f12.buf)
  return cmap.buf
}

/** @param {string} s */
function utf16be(s) {
  const out = new Uint8Array(s.length * 2)
  const view = new DataView(out.buffer)
  for (let i = 0; i < s.length; i++) view.setUint16(i * 2, s.charCodeAt(i), false)
  return out
}

/** @param {string} s */
function macRoman(s) {
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    out[i] = c >= 0x20 && c <= 0x7e ? c : 0x3f
  }
  return out
}

/** @param {string} s */
function fnv1aHex(s) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/**
 * @param {string} familyName
 * @param {number[]} codePoints
 * @param {string} [copyright]
 * @param {string} [license]
 */
function buildName(familyName, codePoints, copyright, license) {
  const family = (familyName || DEFAULT_FONT_NAME).trim() || DEFAULT_FONT_NAME
  const asciiStem = family.replace(/[^A-Za-z0-9-]/g, '').slice(0, 32) || 'IDSWorkshop'
  // One glyph is named by its code point; a set of glyphs by how many there are.
  const lead = codePoints.length === 1 ? codePoints[0].toString(16).toUpperCase() : `G${codePoints.length}`
  const tag = `${lead}-${fnv1aHex(`${family}\0${codePoints.join(',')}`)}`
  const psName = `${asciiStem}-${tag}`
  const copyText = copyright || 'Composed with IDS Workshop (https://ids.mkpo.li). Derived from bundled open-source CJK fonts.'
  const licText = license || 'Source font licences apply (including SIL OFL 1.1 and CC BY-SA 3.0 for KanjiVG-assisted cuts). See https://ids.mkpo.li/sources.'
  /** @type {[number, string][]} */
  const entries = [
    [0, copyText],
    [1, family],
    [2, 'Regular'],
    [3, `${psName}-1.0`],
    [4, `${family} Regular`],
    [5, 'Version 1.0'],
    [6, `${psName}-Regular`],
    [13, licText],
    [14, 'https://ids.mkpo.li/sources'],
  ]
  /** @type {{ platform: number, encoding: number, lang: number, id: number, data: Uint8Array }[]} */
  const records = []
  for (const [id, text] of entries) {
    records.push({ platform: 1, encoding: 0, lang: 0, id, data: macRoman(text) })
  }
  for (const [id, text] of entries) {
    records.push({ platform: 3, encoding: 1, lang: 0x0409, id, data: utf16be(text) })
  }
  const stringOffset = 6 + records.length * 12
  let totalStr = 0
  for (const r of records) totalStr += r.data.length
  const w = new Writer(stringOffset + totalStr)
  w.u16(0) // format
  w.u16(records.length)
  w.u16(stringOffset)
  let off = 0
  for (const r of records) {
    w.u16(r.platform)
    w.u16(r.encoding)
    w.u16(r.lang)
    w.u16(r.id)
    w.u16(r.data.length)
    w.u16(off)
    off += r.data.length
  }
  for (const r of records) w.bytes(r.data)
  return w.buf
}

/** @typedef {{ codePoint: number, contours: TtfContour[], advance?: number }} FontGlyph */

/**
 * Build a minimal, spec-compliant TrueType (`.ttf`) font binary containing `.notdef` (gid 0)
 * and one composed glyph (gid 1) mapped to `codePoint`.
 * @param {{ contours: TtfContour[], codePoint?: number, familyName?: string, copyright?: string, license?: string, upem?: number, ascent?: number, descent?: number }} options
 * @returns {Uint8Array}
 */
export function buildTtf({ contours, codePoint = DEFAULT_CODE_POINT, ...options }) {
  return buildFont({ ...options, glyphs: [{ codePoint, contours }] })
}

/**
 * Build a TrueType (`.ttf`) font binary of `.notdef` (gid 0) and `glyphs`, each mapped to its code
 * point with its advance (the em when not given).
 * @param {{ glyphs: FontGlyph[], familyName?: string, copyright?: string, license?: string, upem?: number, ascent?: number, descent?: number }} options
 * @returns {Uint8Array}
 */
export function buildFont({
  glyphs,
  familyName = DEFAULT_FONT_NAME,
  copyright,
  license,
  upem = 1000,
  ascent = 880,
  descent = -120,
}) {
  const sorted = [...glyphs].sort((a, b) => a.codePoint - b.codePoint)
  for (const [i, glyph] of sorted.entries()) {
    if (!isValidCodePoint(glyph.codePoint)) throw new RangeError(`Invalid code point: ${glyph.codePoint}`)
    if (i && sorted[i - 1].codePoint === glyph.codePoint) throw new RangeError(`Code point mapped twice: ${formatCodePoint(glyph.codePoint)}`)
  }
  if (sorted.length + 1 > 0xffff) throw new RangeError(`Too many glyphs (${sorted.length})`)

  // Glyph 0 (.notdef): clean hollow box
  const notdef = encodeGlyph([
    [
      { x: 100, y: 0, on: true },
      { x: 100, y: 780, on: true },
      { x: 900, y: 780, on: true },
      { x: 900, y: 0, on: true },
    ],
    [
      { x: 180, y: 80, on: true },
      { x: 820, y: 80, on: true },
      { x: 820, y: 700, on: true },
      { x: 180, y: 700, on: true },
    ],
  ])
  const encoded = [notdef, ...sorted.map(glyph => encodeGlyph(glyph.contours))]
  const advances = [upem, ...sorted.map(glyph => Math.max(0, Math.round(glyph.advance ?? upem)))]
  const inked = encoded.filter(glyph => glyph.nContours)

  let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity
  for (const glyph of inked) {
    if (glyph.xMin < xMin) xMin = glyph.xMin
    if (glyph.yMin < yMin) yMin = glyph.yMin
    if (glyph.xMax > xMax) xMax = glyph.xMax
    if (glyph.yMax > yMax) yMax = glyph.yMax
  }

  // glyf + loca (format 1: uint32 offsets)
  const glyf = new Uint8Array(encoded.reduce((sum, glyph) => sum + glyph.bytes.length, 0))
  const loca = new Writer((encoded.length + 1) * 4)
  let at = 0
  for (const glyph of encoded) {
    loca.u32(at)
    glyf.set(glyph.bytes, at)
    at += glyph.bytes.length
  }
  loca.u32(at)

  // head (54 bytes)
  const head = new Writer(54)
  head.u32(0x00010000) // majorVersion=1, minorVersion=0
  head.u32(0x00010000) // fontRevision=1.0
  head.u32(0) // checkSumAdjustment (patched after assembly)
  head.u32(0x5f0f3cf5) // magicNumber
  head.u16(0x000b) // flags
  head.u16(upem)
  const macEpoch = BigInt(Math.floor(Date.now() / 1000) + 2082844800)
  const macHi = Number((macEpoch >> 32n) & 0xffffffffn)
  const macLo = Number(macEpoch & 0xffffffffn)
  head.u32(macHi); head.u32(macLo) // created
  head.u32(macHi); head.u32(macLo) // modified
  head.i16(xMin); head.i16(yMin); head.i16(xMax); head.i16(yMax)
  head.u16(0) // macStyle
  head.u16(8) // lowestRecPPEM
  head.i16(2) // fontDirectionHint
  head.i16(1) // indexToLocFormat = long (uint32)
  head.i16(0) // glyphDataFormat

  let advanceWidthMax = 0
  for (const advance of advances) if (advance > advanceWidthMax) advanceWidthMax = advance
  let minRightSideBearing = Infinity
  for (let i = 0; i < encoded.length; i++) {
    const glyph = encoded[i]
    const rsb = glyph.nContours ? advances[i] - glyph.xMax : advances[i]
    if (rsb < minRightSideBearing) minRightSideBearing = rsb
  }

  // hhea (36 bytes)
  const hhea = new Writer(36)
  hhea.u32(0x00010000)
  hhea.i16(ascent)
  hhea.i16(descent)
  hhea.i16(0) // lineGap
  hhea.u16(advanceWidthMax) // advanceWidthMax
  hhea.i16(xMin) // minLeftSideBearing
  hhea.i16(minRightSideBearing) // minRightSideBearing
  hhea.i16(xMax)
  hhea.i16(1); hhea.i16(0); hhea.i16(0) // caret
  hhea.i16(0); hhea.i16(0); hhea.i16(0); hhea.i16(0) // reserved
  hhea.i16(0) // metricDataFormat
  hhea.u16(encoded.length) // numberOfHMetrics

  // hmtx
  const hmtx = new Writer(encoded.length * 4)
  for (const [i, glyph] of encoded.entries()) { hmtx.u16(advances[i]); hmtx.i16(glyph.xMin) }

  let maxPoints = 0, maxContours = 0
  for (const glyph of encoded) {
    if (glyph.nPoints > maxPoints) maxPoints = glyph.nPoints
    if (glyph.nContours > maxContours) maxContours = glyph.nContours
  }

  // maxp (32 bytes, v1.0)
  const maxp = new Writer(32)
  maxp.u32(0x00010000)
  maxp.u16(encoded.length) // numGlyphs
  maxp.u16(maxPoints)
  maxp.u16(maxContours)
  maxp.u16(0) // maxCompositePoints
  maxp.u16(0) // maxCompositeContours
  maxp.u16(1) // maxZones (1 for unhinted TrueType)
  for (let i = 0; i < 8; i++) maxp.u16(0)

  // OS/2 (96 bytes, v4)
  const os2 = new Writer(96)
  os2.u16(4) // version
  os2.i16(Math.round(advances.reduce((sum, advance) => sum + advance, 0) / advances.length)) // xAvgCharWidth
  os2.u16(400) // usWeightClass
  os2.u16(5) // usWidthClass
  os2.u16(0) // fsType (installable)
  os2.i16(650); os2.i16(600); os2.i16(0); os2.i16(75) // ySubscript
  os2.i16(650); os2.i16(600); os2.i16(0); os2.i16(350) // ySuperscript
  os2.i16(50); os2.i16(300) // yStrikeout
  os2.i16(0) // sFamilyClass
  for (let i = 0; i < 10; i++) os2.u8(0) // panose
  os2.u32(0); os2.u32(0); os2.u32(0); os2.u32(0) // ulUnicodeRange1..4
  os2.ascii('IDSW') // achVendID
  os2.u16(0x00c0) // fsSelection: REGULAR | USE_TYPO_METRICS
  os2.u16(Math.min(sorted[0]?.codePoint ?? 0xffff, 0xffff)) // usFirstCharIndex
  os2.u16(Math.min(sorted.at(-1)?.codePoint ?? 0xffff, 0xffff)) // usLastCharIndex
  os2.i16(ascent) // sTypoAscender
  os2.i16(descent) // sTypoDescender
  os2.i16(0) // sTypoLineGap
  os2.u16(ascent) // usWinAscent
  os2.u16(-descent) // usWinDescent
  os2.u32(1); os2.u32(0) // ulCodePageRange1..2
  os2.i16(500) // sxHeight
  os2.i16(720) // sCapHeight
  os2.u16(0) // usDefaultChar
  os2.u16(0x0020) // usBreakChar
  os2.u16(0) // usMaxContext

  // post (32 bytes, v3.0)
  const post = new Writer(32)
  post.u32(0x00030000)
  for (let i = 0; i < 7; i++) post.u32(0)

  const cmap = buildCmap(sorted.map((glyph, i) => ({ codePoint: glyph.codePoint, glyph: i + 1 })))
  const name = buildName(familyName, sorted.map(glyph => glyph.codePoint), copyright, license)

  /** @type {[string, Uint8Array][]} */
  const tables = [
    ['OS/2', os2.buf],
    ['cmap', cmap],
    ['glyf', glyf],
    ['head', head.buf],
    ['hhea', hhea.buf],
    ['hmtx', hmtx.buf],
    ['loca', loca.buf],
    ['maxp', maxp.buf],
    ['name', name],
    ['post', post.buf],
  ]

  const numTables = tables.length
  const maxPow2 = 1 << Math.floor(Math.log2(numTables))
  const searchRange = maxPow2 * 16
  const entrySelector = Math.floor(Math.log2(numTables))
  const rangeShift = numTables * 16 - searchRange

  let offset = 12 + numTables * 16
  /** @type {{ tag: string, raw: Uint8Array, padded: Uint8Array, sum: number, offset: number }[]} */
  const placed = []
  for (const [tag, raw] of tables) {
    const padded = pad4(raw)
    placed.push({ tag, raw, padded, sum: checksum(raw), offset })
    offset += padded.length
  }

  const sfnt = new Writer(offset)
  sfnt.u32(0x00010000) // sfntVersion (TrueType)
  sfnt.u16(numTables)
  sfnt.u16(searchRange)
  sfnt.u16(entrySelector)
  sfnt.u16(rangeShift)
  let headOffset = 0
  for (const t of placed) {
    if (t.tag === 'head') headOffset = t.offset
    sfnt.ascii(t.tag)
    sfnt.u32(t.sum)
    sfnt.u32(t.offset)
    sfnt.u32(t.raw.length)
  }
  for (const t of placed) sfnt.bytes(t.padded)

  // Patch head.checkSumAdjustment
  const adjustment = (0xb1b0afba - checksum(sfnt.buf)) >>> 0
  sfnt.view.setUint32(headOffset + 8, adjustment, false)
  return sfnt.buf
}
