import { describe, expect, it } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { createPartIndex } from '../src/core/part-index.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data/han-part-index.json.gz'))).toString('utf8'))
const index = createPartIndex(data)

describe('Han Part Index v1', () => {
  it('assigns every spelling to at most one opaque P-nnnnn part', () => {
    const ids = new Set()
    const spellings = new Set()
    for (const part of index.parts) {
      expect(part.id).toMatch(/^P-\d{5}$/)
      expect(ids.has(part.id)).toBe(false)
      ids.add(part.id)
      for (const s of part.spellings) {
        expect(spellings.has(s.text)).toBe(false)
        spellings.add(s.text)
        expect(index.partIdOf(s.text)).toBe(part.id)
      }
    }
    expect(index.parts.length).toBeGreaterThan(2000)
  })

  it('groups 卝 with ⻀ as near-equivalent while keeping 艹, ⺿, ⻀ as distinct grass siblings', () => {
    expect(index.samePart('卝', '⻀')).toBe(true)
    expect(index.samePart('艹\u{E0101}', '⻀')).toBe(true)
    expect(index.samePart('艹', '⻀')).toBe(true)
    expect(index.spellingTier('卝')).toBe('near')
    expect(index.spellingTier('⻀')).toBe('exact')
    expect(index.partKeyOf('卝')).toBe('⻀')

    expect(index.samePart('艹', '⺾')).toBe(true)
    expect(index.samePart('艹', '⺿')).toBe(false)
    expect(index.samePart('艹', '⻀')).toBe(false)
    expect(index.samePart('⺿', '⻀')).toBe(false)
    expect(index.relationsOf('⻀', 'sibling').length).toBeGreaterThanOrEqual(2)
  })

  it('groups duplicate encodings (亻/⺅, 刂/⺉, 王/⺩) and keeps positional pairs apart', () => {
    expect(index.samePart('亻', '⺅')).toBe(true)
    expect(index.spellingTier('⺅')).toBe('exact')
    expect(index.samePart('刂', '⺉')).toBe(true)
    expect(index.samePart('王', '⺩')).toBe(true)
    expect(index.spellingTier('⺩')).toBe('near')

    const positionalPairs = [['人', '亻'], ['火', '灬'], ['竹', '𥫗'], ['手', '扌'], ['水', '氵'], ['玉', '𤣩'], ['艸', '艹']]
    for (const [base, form] of positionalPairs) {
      expect(index.samePart(base, form)).toBe(false)
      const rels = index.relationsOf(base, 'positional')
      expect(rels.some(r => r.to === index.partIdOf(form) || r.from === index.partIdOf(form))).toBe(true)
    }
  })

  it('indexes unencoded &X-nnnnn; parts alongside BabelStone {n} numbers', () => {
    expect(index.samePart('&X-00001;', '{1}')).toBe(true)
    expect(index.partKeyOf('{1}')).toBe('&X-00001;')
    expect(index.partOf('&X-00001;')?.kind).toBe('unencoded')
  })

  it('never merges any row from data/positional-forms.tsv into one part', () => {
    const rows = fs.readFileSync(path.join(ROOT, 'data/positional-forms.tsv'), 'utf8')
      .split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => l.split('\t'))
    for (const [, base, form] of rows) {
      expect(index.samePart(base, form)).toBe(false)
    }
  })
})
