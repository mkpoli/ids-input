import { describe, expect, test } from 'bun:test'
import * as fontkit from 'fontkit'
import { assignPua, encoded, pieces, typstMarkup } from '../demo/lib/typeset/text.js'
import { buildFont, contoursFromCommands } from '../demo/lib/ttf.js'
import { contoursPath } from '../demo/lib/typeset/export.js'

describe('pieces', () => {
  test('a well-formed description is one piece and text runs on after it', () => {
    expect(pieces('會⿰禾⿱尤旨山')).toEqual([
      { text: '會', description: false },
      { text: '⿰禾⿱尤旨', description: true },
      { text: '山', description: false },
    ])
  })

  test('an operator without its parts stays a character', () => {
    expect(pieces('⿰亻')).toEqual([{ text: '⿰', description: false }, { text: '亻', description: false }])
  })

  test('a selector and a combining mark stay with their character', () => {
    expect(pieces('葛\u{E0100}é')).toEqual([{ text: '葛\u{E0100}', description: false }, { text: 'é', description: false }])
  })
})

describe('assignPua', () => {
  test('gives each description a code point in order, skipping those the passage uses', () => {
    const list = pieces('\uE000⿰亻⿱七木，⿱艹⿵門柬⿰亻⿱七木')
    const pua = assignPua(list)
    expect([...pua]).toEqual([['⿰亻⿱七木', 0xe001], ['⿱艹⿵門柬', 0xe002]])
    expect(encoded(list, pua)).toBe('\uE000\uE001，\uE002\uE001')
  })

  test('gives a character with marks or a selector its own code point, apart from its bare letter', () => {
    const list = pieces('Cafe\u0301 the 葛\u{E0100}葛')
    const pua = assignPua(list)
    expect([...pua]).toEqual([['e\u0301', 0xe000], ['葛\u{E0100}', 0xe001]])
    expect(encoded(list, pua)).toBe('Caf\uE000 the \uE001葛')
  })

  test('writes a piece the font does not draw as written', () => {
    const list = pieces('會⿰禾⿱尤旨山⿱艹⿵門柬')
    const pua = assignPua(list)
    expect(encoded(list, pua, codePoint => codePoint === 0xe000)).toBe('會\uE000山⿱艹⿵門柬')
  })

  test('keeps the code points given before while their descriptions stay', () => {
    const first = assignPua(pieces('⿰亻⿱七木⿱艹⿵門柬'))
    const second = assignPua(pieces('⿱艹⿵門柬'), first)
    expect(second.get('⿱艹⿵門柬')).toBe(0xe001)
  })
})

describe('typstMarkup', () => {
  test('escapes markup and keeps each line a line', () => {
    expect(typstMarkup('#a *b*\n_c_ $d$\n\nnext')).toBe('\\#a \\*b\\* \\\n\\_c\\_ \\$d\\$\n\nnext')
  })

  test('keeps a numbered line and dots as text', () => {
    expect(typstMarkup('1. 第一章...')).toBe('1\\. 第一章\\.\\.\\.')
    expect(typstMarkup('3.5 dots. done')).toBe('3.5 dots. done')
  })
})

describe('buildFont', () => {
  const square = contoursFromCommands([
    { command: 'moveTo', args: [100, -100] },
    { command: 'lineTo', args: [900, -100] },
    { command: 'quadraticCurveTo', args: [900, 800, 500, 800] },
    { command: 'bezierCurveTo', args: [300, 800, 100, 600, 100, 400] },
    { command: 'closePath', args: [] },
  ])

  test('maps every glyph to its code point, with its advance, in a font fontkit reads', () => {
    const glyphs = [
      { codePoint: 0x6c38, contours: square },
      { codePoint: 0x41, contours: square, advance: 600 },
      { codePoint: 0x20, contours: [], advance: 250 },
      { codePoint: 0xe000, contours: square },
      { codePoint: 0xe001, contours: square },
      { codePoint: 0x20000, contours: square },
    ]
    const font = /** @type {any} */ (fontkit.create(Buffer.from(buildFont({ glyphs, familyName: 'IDS Typeset' }))))
    expect(font.familyName).toBe('IDS Typeset')
    expect(font.numGlyphs).toBe(7)
    for (const { codePoint, advance } of glyphs) {
      const glyph = font.glyphForCodePoint(codePoint)
      expect(glyph.id, codePoint.toString(16)).not.toBe(0)
      expect(glyph.advanceWidth).toBe(advance ?? 1000)
    }
    expect(font.glyphForCodePoint(0x20).path.commands).toHaveLength(0)
    expect(font.glyphForCodePoint(0xe001).bbox.maxY).toBe(800)
  })

  test('maps U+FFFF in format 12 only, and the BMP past format 4\'s length', () => {
    const glyphs = [{ codePoint: 0xffff, contours: square }, ...Array.from({ length: 9000 }, (_, i) => ({ codePoint: 0x4e00 + i * 2, contours: [] }))]
    const font = /** @type {any} */ (fontkit.create(Buffer.from(buildFont({ glyphs: glyphs.sort((x, y) => x.codePoint - y.codePoint) }))))
    expect(font.glyphForCodePoint(0xffff).id).not.toBe(0)
    expect(font.glyphForCodePoint(0x4e00 + 8999 * 2).id).not.toBe(0)
  })

  test('refuses a code point mapped twice', () => {
    expect(() => buildFont({ glyphs: [{ codePoint: 0x41, contours: square }, { codePoint: 0x41, contours: square }] })).toThrow(RangeError)
  })

  test('the outline path closes each contour and keeps its curves', () => {
    const d = contoursPath(square)
    expect(d.startsWith('M100 -100')).toBe(true)
    expect(d).toContain('Q')
    expect(d.endsWith('Z')).toBe(true)
  })
})
