import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { compose, hasUnicodeGlyph, unicodeSource } from '@han-compose/composer'
import { smallSealSource } from '@han-compose/composer/small-seal'
import { babelStoneAdapter, parseSealIdsTable, readSealIdsMeta, isSmallSeal } from '../src/adapter/index.js'

const sealIdsText = gunzipSync(readFileSync(new URL('../data/seal-ids.tsv.gz', import.meta.url))).toString('utf8')
const chiseDoc = JSON.parse(gunzipSync(readFileSync(new URL('../data/small-seal.json.gz', import.meta.url))).toString('utf8'))
const OPS = new Set('⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻⿼⿽⿾⿿㇯〾')

describe('seal-ids.tsv.gz', () => {
  it('parses 8,000+ strict all-Small-Seal descriptions with no self-references', () => {
    const rows = readSealIdsMeta(sealIdsText)
    expect(rows.length).toBeGreaterThan(8000)
    for (const row of rows) {
      expect(isSmallSeal(row.char)).toBe(true)
      expect(row.tier === 'editorial' || row.tier === 'derived').toBe(true)
      for (const ch of row.ids) {
        if (OPS.has(ch)) continue
        expect(ch).not.toBe(row.char)
        expect(isSmallSeal(ch)).toBe(true)
      }
    }
  })

  it('supports tier and minSim filtering in parseSealIdsTable', () => {
    const all = parseSealIdsTable(sealIdsText)
    const high = parseSealIdsTable(sealIdsText, { minSim: 0.9 })
    expect(all.size).toBeGreaterThan(high.size)
    expect(high.size).toBeGreaterThan(100)
    // U+3D01E (福) resolves recursively using bridged 口 (u:3D374) and 示 (u:3D012)
    expect(all.get('\u{3D01E}')?.[0]?.text).toBe('⿰\u{3D012}⿱⿱\u{3D000}\u{3D374}\u{3F912}')
    expect(all.get('\u{3D01E}')?.[0]?.sources).toEqual(['sealie'])
  })

  it('merges into babelStoneAdapter behind CHISE source entries', async () => {
    const adapter = babelStoneAdapter({ smallSeal: chiseDoc, sealIdsText })
    const table = await adapter.table()
    // CHISE source entry stays first on U+3D10C (玨)
    const jue = table.get('\u{3D10C}') ?? []
    expect(jue[0]?.sources).toEqual(['chise'])
    expect(jue[0]?.text).toBe('⿰\u{3D06D}\u{3D06D}')
    // Characters CHISE lacks (like U+3D01E 福) are now populated from seal-ids.tsv.gz
    expect(chiseDoc.table['\u{3D01E}']).toBeUndefined()
    expect(table.get('\u{3D01E}')?.[0]?.sources).toEqual(['sealie'])
  })

  it('rejects unsupported format headers', () => {
    expect(() => readSealIdsMeta('# format=ids-input/seal-ids@99\n')).toThrow()
  })

  it('composes derived Small Seal IDS and previously missing Seal characters via @han-compose/composer', async () => {
    const all = parseSealIdsTable(sealIdsText)
    const fuSeq = all.get('\u{3D01E}')?.[0]?.text ?? ''
    expect(fuSeq).toBe('⿰\u{3D012}⿱⿱\u{3D000}\u{3D374}\u{3F912}')
    const source = smallSealSource({ fallback: unicodeSource() })
    const fuDrawn = await compose(source, fuSeq)
    expect(fuDrawn.d.length).toBeGreaterThan(100)

    // U+3FC3F (previously missing from Kaiyuan) now draws via Sealie Unicode fallback shards
    const lastSeal = '\u{3FC3F}'
    expect(hasUnicodeGlyph(lastSeal)).toBe(true)
    const lastDrawn = await compose(source, `⿰\u{3D06D}${lastSeal}`)
    expect(lastDrawn.d.length).toBeGreaterThan(100)
  })
})
