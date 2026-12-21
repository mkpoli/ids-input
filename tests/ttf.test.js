import { describe, expect, test } from 'bun:test'
import { buildTtf, contoursFromPath, contoursFromSvg, formatCodePoint, parseCodePoint, ttfUnsupportedReason } from '../demo/lib/ttf.js'

describe('parseCodePoint', () => {
  test('parses U+hex, 0xhex, bare hex, and single characters (BMP & astral)', () => {
    expect(parseCodePoint('U+0041')).toBe(0x0041)
    expect(parseCodePoint('U+E000')).toBe(0xe000)
    expect(parseCodePoint('u+20000')).toBe(0x20000)
    expect(parseCodePoint('0x53E4')).toBe(0x53e4)
    expect(parseCodePoint('E001')).toBe(0xe001)
    expect(parseCodePoint('古')).toBe(0x53e4)
    expect(parseCodePoint('𠀀')).toBe(0x20000)
    expect(formatCodePoint(0xe000)).toBe('U+E000')
    expect(formatCodePoint(0x20000)).toBe('U+20000')
  })

  test('rejects surrogates, control chars, out-of-range, and multi-char strings', () => {
    expect(parseCodePoint('')).toBeNull()
    expect(parseCodePoint('U+001F')).toBeNull()
    expect(parseCodePoint('U+D800')).toBeNull()
    expect(parseCodePoint('U+DFFF')).toBeNull()
    expect(parseCodePoint('U+110000')).toBeNull()
    expect(parseCodePoint('ab')).toBeNull()
  })
})

describe('contoursFromSvg and ttfUnsupportedReason', () => {
  test('flips SVG y-down coordinates into TrueType y-up em units, converts cubics, and strips defs/mask', () => {
    const svg = '<svg viewBox="0 0 1000 1000"><defs><mask id="m"><path d="M0 0 L500 0 L500 500 Z"/></mask></defs><rect width="1000" height="1000" fill="#fff"/><path fill="#000" d="M100 100 L900 100 C900 500 500 900 100 900 Z"/><path fill="none" stroke="#888" d="M0 0 L100 100 Z"/></svg>'
    expect(ttfUnsupportedReason(svg)).toBe('mask')
    const contours = contoursFromSvg(svg)
    expect(contours.length).toBe(1)
    expect(contours[0][0]).toEqual({ x: 100, y: 780, on: true })
    expect(contours[0][1]).toEqual({ x: 900, y: 780, on: true })
    expect(contours[0].some(p => !p.on)).toBe(true)
  })

  test('detects text (emoji) and shape clipPath as unsupported, while allowing canvas rect clipPath', () => {
    expect(ttfUnsupportedReason('<svg><text>😀</text></svg>')).toBe('text')
    expect(ttfUnsupportedReason('<svg><clipPath id="c"><path d="M0 0L10 0L10 10Z"/></clipPath></svg>')).toBe('clip')
    expect(ttfUnsupportedReason('<svg><defs><clipPath id="c" clipPathUnits="userSpaceOnUse"><rect x="0" y="0" width="1000" height="1000"/></clipPath></defs><path d="M0 0 L10 0 L10 10 Z"/></svg>')).toBeNull()
    expect(ttfUnsupportedReason('<svg><path d="M0 0 L10 0 L10 10 Z"/></svg>')).toBeNull()
  })

  test('handles relative commands and Q/T curves', () => {
    const contours = contoursFromPath('M100 100 l200 0 q0 100 -100 100 t-100 -100 z')
    expect(contours.length).toBe(1)
    expect(contours[0].length).toBeGreaterThanOrEqual(4)
  })
})

describe('buildTtf', () => {
  test('produces valid SFNT with unsigned BMP cmap delta, maxZones=1, license records, and distinct PS names', () => {
    const contours = contoursFromSvg('<svg viewBox="0 0 1000 1000"><path d="M100 100 L900 100 L900 900 L100 900 Z"/></svg>')
    for (const cp of [0x0041, 0x53e4, 0xe000, 0x20000]) {
      const bytes = buildTtf({ contours, codePoint: cp, familyName: '天' })
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      expect(view.getUint32(0, false)).toBe(0x00010000)
      const numTables = view.getUint16(4, false)
      expect(numTables).toBe(10)

      /** @type {Record<string, { offset: number, length: number }>} */
      const dir = {}
      const tags = []
      for (let i = 0; i < numTables; i++) {
        const off = 12 + i * 16
        const tag = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3])
        tags.push(tag)
        dir[tag] = { offset: view.getUint32(off + 8, false), length: view.getUint32(off + 12, false) }
      }
      expect(tags).toEqual([...tags].sort())

      // Verify full-file checksum equals 0xB1B0AFBA
      let sum = 0
      for (let i = 0; i < bytes.length; i += 4) sum = (sum + view.getUint32(i, false)) >>> 0
      expect(sum).toBe(0xb1b0afba)

      // Verify maxp.maxZones === 1 (offset 14 inside maxp)
      expect(view.getUint16(dir.maxp.offset + 14, false)).toBe(1)

      // Verify BMP cmap format 4 maps cp -> glyph 1 via unsigned modulo-65536 idDelta
      if (cp <= 0xffff) {
        const f4 = dir.cmap.offset + view.getUint32(dir.cmap.offset + 4 + 4, false)
        const idDelta = view.getUint16(f4 + 14 + 4 + 2 + 4, false)
        expect((cp + idDelta) & 0xffff).toBe(1)
      }
    }

    // Distinct non-Latin family names produce distinct PostScript / Unique ID name tables
    const a = buildTtf({ contours, codePoint: 0xe000, familyName: '天' })
    const b = buildTtf({ contours, codePoint: 0xe000, familyName: '地' })
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false)
  })

  test('rejects glyphs exceeding TrueType 16-bit point limit', () => {
    const huge = [Array.from({ length: 66000 }, (_, i) => ({ x: i % 1000, y: 0, on: true }))]
    expect(() => buildTtf({ contours: huge, codePoint: 0xe000 })).toThrow(RangeError)
  })
})
