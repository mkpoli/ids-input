import { describe, expect, it } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { createPartIndex } from '../src/core/part-index.js'
import { exportIds, partTree } from '../src/core/ids-dialects.js'
import { isNode, parse } from '../src/core/ids.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const index = createPartIndex(
  JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data/han-part-index.json.gz'))).toString('utf8')),
)

/** Extract operator skeleton only (leaves replaced by `_`) to verify invariant 5. */
function operatorSkeleton(seq) {
  const { tree } = parse(seq)
  const walk = node => isNode(node) ? [node.op, ...node.parts.map(walk)] : '_'
  return walk(tree)
}

const DIALECTS = ['written', 'unicode', 'ivs', 'babelstone']

describe('Dialectical IDS export', () => {
  it('normalizes 卝 / ⻀ / 艹+E0101 / 艹 consistently per dialect', () => {
    const inputs = ['⿰女⿱卝辰', '⿰女⿱⻀辰', '⿰女⿱艹\u{E0101}辰', '⿰女⿱艹辰', '⿰女⿱艹\uFE00辰']
    for (const input of inputs) {
      expect(exportIds(input, 'written', index).text).toBe(input)
      expect(exportIds(input, 'unicode', index).text).toBe('⿰女⿱卝辰')
      expect(exportIds(input, 'ivs', index).text).toBe('⿰女⿱艹\u{E0101}辰')
      expect(exportIds(input, 'babelstone', index).text).toBe('⿰女⿱卝辰')
    }
  })

  it('keeps 艹, ⺿, ⻀ apart across all dialects and reports lossy when no unified ideograph exists', () => {
    const split = exportIds('⿱⺿化', 'unicode', index)
    expect(split.text).toBe('⿱⺿化')
    expect(split.lossy).toHaveLength(1)
    expect(split.lossy[0].reason).toBe('no-unified-ideograph')
    expect(exportIds('⿱⺿化', 'ivs', index).text).toBe('⿱艹\u{E0102}化')
    expect(exportIds('⿱⺿化', 'ivs', index).lossy).toHaveLength(0)

    expect(exportIds('⿱⺾化', 'unicode', index).text).toBe('⿱艹化')
    expect(exportIds('⿱⺾化', 'ivs', index).text).toBe('⿱艹\u{E0100}化')
  })

  it('normalizes duplicate radical encodings, Kangxi radicals, walk/ear/eat forms, and unencoded parts cleanly', () => {
    expect(exportIds('⿰⺅木', 'unicode', index).text).toBe('⿰亻木')
    expect(exportIds('⿰木⺉', 'unicode', index).text).toBe('⿰木刂')
    expect(exportIds('⿰⺩主', 'unicode', index).text).toBe('⿰王主')
    expect(exportIds('⿰⼈⽊', 'unicode', index).text).toBe('⿰人木')
    expect(exportIds('⿰口⻏', 'unicode', index).text).toBe('⿰口阝')
    expect(exportIds('⿰⻖口', 'unicode', index).text).toBe('⿰阝口')
    expect(exportIds('⿰⻝反', 'unicode', index).text).toBe('⿰飠反')
    expect(exportIds('⿺辶元', 'unicode', index).text).toBe('⿺辶元')
    expect(exportIds('⿺⻎元', 'unicode', index).text).toBe('⿺⻎元')
    expect(exportIds('⿱{1}口', 'unicode', index).text).toBe('⿱&X-00001;口')
    expect(exportIds('⿱&X-00001;口', 'babelstone', index).text).toBe('⿱{1}口')
    // Unencoded part without BabelStone number stays &X-nnnnn; and reports lossy
    const noNum = index.parts.find(p => p.kind === 'unencoded' && !p.spellings.some(s => /^\{\d+\}$/.test(s.text)))
    expect(noNum).toBeTruthy()
    const exported = exportIds(`⿰木${noNum.head}`, 'babelstone', index)
    expect(exported.text).toBe(`⿰木${noNum.head}`)
    expect(exported.lossy).toHaveLength(1)
    expect(exported.lossy[0].reason).toBe('no-babelstone-number')
  })

  it('satisfies all seven invariants across synthetic pairs and corpus samples', () => {
    const corpus = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data/babelstone-ids.tsv.gz'))).toString('utf8')
      .split(/\r?\n/)
      .filter(l => l && !l.startsWith('#'))
      .slice(0, 250)
      .map(l => l.split('\t')[2]?.replace(/\([^)]*\)/g, '').trim())
      .filter(s => s && !parse(s).problem)

    const samples = [
      '⿰女⿱卝辰', '⿰女⿱⻀辰', '⿰女⿱艹\u{E0101}辰', '⿰女⿱艹辰',
      '⿱⺿化', '⿱艹化', '⿱艹\u{E0102}化', '⿱⺾化', '⿱艹\u{E0100}化',
      '⿰⺅木', '⿰亻木', '⿰木⺉', '⿰木刂', '⿰⺩主', '⿰王主',
      '⿱{1}口', '⿱&X-00001;口',
      ...corpus,
    ]

    for (const seq of samples) {
      const basePartTree = partTree(seq, index)
      const baseSkeleton = operatorSkeleton(seq)

      // Invariant 1: written text survives
      expect(exportIds(seq, 'written', index).text).toBe(seq)

      for (const dialect of DIALECTS) {
        const res = exportIds(seq, dialect, index)
        // Invariant 7: versioned
        expect(res.indexVersion).toBe(index.version)
        expect(res.dialect).toBe(dialect)
        // Invariant 2: part stability
        expect(partTree(res.text, index)).toEqual(basePartTree)
        // Invariant 4: idempotence
        expect(exportIds(res.text, dialect, index).text).toBe(res.text)
        // Invariant 5: structure untouched
        expect(operatorSkeleton(res.text)).toEqual(baseSkeleton)
        // Invariant 6: NFC-safe (for all normalized dialects)
        if (dialect !== 'written') {
          expect(res.text).toBe(res.text.normalize('NFC'))
        }
      }
    }

    // Invariant 3: convergence — equal part-id trees produce equal strings
    const equivalentGroups = [
      ['⿰女⿱卝辰', '⿰女⿱⻀辰', '⿰女⿱艹\u{E0101}辰', '⿰女⿱艹辰'],
      ['⿱⺿化', '⿱艹化', '⿱艹\u{E0102}化'],
      ['⿱艹化', '⿱⺾化', '⿱艹\u{E0100}化'],
      ['⿰⺅木', '⿰亻木'],
      ['⿰木⺉', '⿰木刂'],
      ['⿱{1}口', '⿱&X-00001;口'],
    ]
    for (const group of equivalentGroups) {
      for (const dialect of ['unicode', 'ivs', 'babelstone']) {
        const outputs = new Set(group.map(s => exportIds(s, dialect, index).text))
        expect(outputs.size).toBe(1)
      }
    }
  })
  it('keeps the shape of a compatibility ideograph NFC would fold', () => {
    // 䕃 U+4543 U+E0103 (MJ004167) is described with 艹 U+FA5E, the grass head split into 十十.
    const yin = '⿱\uFA5E隂\u{E0100}'
    expect(exportIds(yin, 'written', index).text).toBe(yin)
    expect(exportIds(yin, 'ivs', index).text).toBe('⿱艹\u{E0102}隂\u{E0100}')
    expect(exportIds(yin, 'unicode', index).text).toBe('⿱⺿隂\u{E0100}')
    // A compatibility ideograph the part index does not hold: 既 U+FA42.
    const kai = exportIds('⿰口\uFA42', 'ivs', index)
    expect(kai.text).toBe('⿰口既\uFE00')
    expect(kai.lossy).toHaveLength(0)
    expect(exportIds(kai.text, 'ivs', index).text).toBe(kai.text)
    const plain = exportIds('⿰口\uFA42', 'unicode', index)
    expect(plain.text).toBe('⿰口既')
    expect(plain.lossy.map(loss => [loss.written, loss.reason])).toEqual([['\uFA42', 'compatibility-ideograph']])
    for (const dialect of ['unicode', 'ivs', 'babelstone']) {
      const { text } = exportIds('⿰口\uFA42', dialect, index)
      expect(text).toBe(text.normalize('NFC'))
    }
  })

  it('leaves text with no compatibility ideograph as before', () => {
    for (const dialect of ['unicode', 'ivs', 'babelstone']) {
      expect(exportIds('⿰口か\u3099', dialect, index).text).toBe('⿰口か\u3099')
      expect(exportIds('⿰口既', dialect, index).lossy).toHaveLength(0)
    }
  })
})
