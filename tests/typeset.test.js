import { describe, expect, test } from 'bun:test'
import * as fontkit from 'fontkit'
import { assignPua, encoded, pieces, typstMarkup } from '../demo/lib/typeset/text.js'
import { createMemoryCheckpointStore } from '../demo/lib/typeset/checkpoint.js'
import { createPassageFontBuilder } from '../demo/lib/typeset/batch.js'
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

  test('spills over into Supplementary PUA-A past the 6,400 BMP PUA slots', () => {
    const list = Array.from({ length: 6500 }, (_, i) => ({ text: `⿰${String.fromCodePoint(0x4e00 + i)}木`, description: true }))
    const pua = assignPua(list)
    expect(pua.size).toBe(6500)
    expect(pua.get(list[0].text)).toBe(0xe000)
    expect(pua.get(list[6399].text)).toBe(0xf8ff)
    expect(pua.get(list[6400].text)).toBe(0xf0000)
    expect(pua.get(list[6499].text)).toBe(0xf0063)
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

  test('builds a font with 48,000+ glyphs without hitting call-stack limits', () => {
    const glyphs = Array.from({ length: 48_100 }, (_, i) => ({
      codePoint: 0x20000 + i,
      contours: i % 100 === 0 ? square : [],
      advance: 1000,
    }))
    const bytes = buildFont({ glyphs, familyName: 'Batch 48k' })
    const font = /** @type {any} */ (fontkit.create(Buffer.from(bytes)))
    expect(font.numGlyphs).toBe(48_101)
    expect(font.glyphForCodePoint(0x20000).id).not.toBe(0)
    expect(font.glyphForCodePoint(0x20000 + 48_099).id).not.toBe(0)
  })
})

describe('createPassageFontBuilder chunked and resumable batching', () => {
  const box = contoursFromCommands([
    { command: 'moveTo', args: [100, 0] },
    { command: 'lineTo', args: [900, 0] },
    { command: 'lineTo', args: [900, 800] },
    { command: 'lineTo', args: [100, 800] },
    { command: 'closePath', args: [] },
  ])

  test('chunks font extraction and drawing, yields between chunks, and resumes from checkpoint after abort', async () => {
    const checkpoint = createMemoryCheckpointStore()
    const drawnItems = []
    const fontChunks = []
    let yields = 0
    const statuses = []
    const controller = new AbortController()

    const passage = Array.from({ length: 120 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('')

    // First run: abort after 50 glyphs are drawn (2 full chunks of 25 persisted).
    const first = createPassageFontBuilder({
      checkpoint,
      chunkSize: 25,
      fontChunkSize: 40,
      previewLimit: 50,
      yieldChunk: async () => { yields++ },
      fetchFontGlyphs: async (_urls, texts) => {
        fontChunks.push(texts.length)
        return Object.fromEntries(texts.map(ch => [ch, null]))
      },
      draw: async (_face, item) => {
        drawnItems.push(item)
        if (drawnItems.length === 51) controller.abort()
        return { contours: box, advance: 1000 }
      },
    })

    await expect(first.build(passage, {
      face: 'regular',
      vertical: false,
      signal: controller.signal,
      onStatus: s => statuses.push(s),
    })).rejects.toThrow()

    expect(fontChunks).toEqual([40, 40, 40])
    expect(yields).toBeGreaterThan(0)
    expect(statuses.some(s => s.phase === 'fonts' && s.done === 120)).toBe(true)
    expect(statuses.some(s => s.phase === 'drawing' && s.done === 50)).toBe(true)

    // Second run with a fresh instance sharing the same checkpoint store: skips the 50 persisted glyphs.
    const resumedDrawn = []
    const resumedStatuses = []
    const second = createPassageFontBuilder({
      checkpoint,
      chunkSize: 25,
      fontChunkSize: 40,
      previewLimit: 50,
      yieldChunk: async () => {},
      fetchFontGlyphs: async (_urls, texts) => Object.fromEntries(texts.map(ch => [ch, null])),
      draw: async (_face, item) => {
        resumedDrawn.push(item)
        return { contours: box, advance: 1000 }
      },
    })

    const result = await second.build(passage, {
      face: 'regular',
      vertical: false,
      onStatus: s => resumedStatuses.push(s),
    })

    expect(resumedDrawn).toHaveLength(70)
    expect(resumedStatuses.some(s => s.phase === 'drawing' && s.cached === 50)).toBe(true)
    expect(resumedStatuses.at(-1)).toEqual({ phase: 'assembling', done: 120, total: 120, cached: 50, failed: 0 })
    expect(result.glyphs.size).toBe(120)
    expect(result.pending).toBe(0)
  })

  test('skips intermediate O(N^2) preview TTF rebuilds for large batches above previewLimit', async () => {
    let previewCalls = 0
    const passage = Array.from({ length: 60 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('')
    const fonts = createPassageFontBuilder({
      checkpoint: createMemoryCheckpointStore(),
      chunkSize: 10,
      previewLimit: 20,
      yieldChunk: async () => {},
      fetchFontGlyphs: async (_urls, texts) => Object.fromEntries(texts.map(ch => [ch, null])),
      draw: async () => ({ contours: box, advance: 1000 }),
    })

    const result = await fonts.build(passage, {
      face: 'serif',
      vertical: false,
      progress: () => { previewCalls++ },
    })

    expect(previewCalls).toBe(0)
    expect(result.glyphs.size).toBe(60)
  })
})
