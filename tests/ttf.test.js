import { describe, expect, test } from 'bun:test'
import { buildTtf, contoursFromPath, contoursFromSvg, formatCodePoint, parseCodePoint } from '../demo/lib/ttf.js'

describe('parseCodePoint', () => {
  test('parses U+hex, 0xhex, bare hex, and single characters (BMP & astral)', () => {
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

describe('contoursFromSvg and contoursFromPath', () => {
  test('flips SVG y-down coordinates into TrueType y-up em units and converts cubics to quadratics', () => {
    const svg = '<svg viewBox="0 0 1000 1000"><rect width="1000" height="1000" fill="#fff"/><path fill="#000" d="M100 100 L900 100 C900 500 500 900 100 900 Z"/><path fill="none" stroke="#888" d="M0 0 L100 100 Z"/></svg>'
    const contours = contoursFromSvg(svg)
    expect(contours.length).toBe(1)
    expect(contours[0][0]).toEqual({ x: 100, y: 780, on: true })
    expect(contours[0][1]).toEqual({ x: 900, y: 780, on: true })
    // Cubic segment produces quadratic off-curve control points
    expect(contours[0].some(p => !p.on)).toBe(true)
  })

  test('handles relative commands and Q/T curves', () => {
    const contours = contoursFromPath('M100 100 l200 0 q0 100 -100 100 t-100 -100 z')
    expect(contours.length).toBe(1)
    expect(contours[0].length).toBeGreaterThanOrEqual(4)
  })
})

describe('buildTtf', () => {
  test('produces a valid SFNT binary with sorted tables and valid checkSumAdjustment for BMP & astral', () => {
    const contours = contoursFromSvg('<svg viewBox="0 0 1000 1000"><path d="M100 100 L900 100 L900 900 L100 900 Z"/></svg>')
    for (const cp of [0xe000, 0x20000]) {
      const bytes = buildTtf({ contours, codePoint: cp, familyName: 'Test Han' })
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      expect(view.getUint32(0, false)).toBe(0x00010000) // TrueType SFNT
      const numTables = view.getUint16(4, false)
      expect(numTables).toBe(10)

      // Verify table tags are strictly ascending ASCII
      const tags = []
      for (let i = 0; i < numTables; i++) {
        const off = 12 + i * 16
        tags.push(String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]))
      }
      expect(tags).toEqual([...tags].sort())

      // Verify full-file checksum equals 0xB1B0AFBA
      let sum = 0
      for (let i = 0; i < bytes.length; i += 4) {
        sum = (sum + view.getUint32(i, false)) >>> 0
      }
      expect(sum).toBe(0xb1b0afba)
    }
  })
})
