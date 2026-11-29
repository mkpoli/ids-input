import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { chainPath, chainStrokes } from '../src/core/chain-shape.js'
import { glyphWikiName } from '../scripts/build_custom_outlines.mjs'

describe('a stroke chain as a line', () => {
  it('joins each stroke to the last and fits the line to the square', () => {
    // 口: up the left side, across and down, back along the bottom, closed.
    expect(chainPath('#(-丨𠃍-一z)')).toBe('M120 880L120 120L880 120L880 880L120 880Z')
    expect(chainPath('-丨𠃍-一z')).toBe(chainPath('#(-丨𠃍-一z)'))
    expect(chainPath('#(H)')).toBe('M120 500L880 500')
    expect(chainPath('#(SH)')).toBe(chainPath('#(𠃊)'))
  })
  it('lifts the pen at b, ignores a crossing and bends a quarter circle', () => {
    expect(chainPath('#(丨b一)').match(/M/g)).toHaveLength(2)
    expect(chainPath('#(丨x3◞◟◜)')).toContain('Q')
    expect(chainPath('#(◟◜◝◞z)').match(/Q/g)).toHaveLength(4)
  })
  it('distinguishes the angular, rounded and hooked forms of 乚', () => {
    expect(chainPath('SH')).toBe('M120 120L120 880L880 880')
    expect(chainPath('SHw')).toBe('M120 120L120 500Q120 880 500 880L880 880')
    expect(chainPath('SHwg')).toBe(chainPath('SHw') + 'L880 637')
    expect(chainPath('乚')).toBe(chainPath('SHwg'))
    expect(chainPath('PHwg')).toContain('Q')
    expect(chainPath('Hg')).toBe('M120 405L880 405L789 595')
  })
  it('draws the rising onset of ㇝ before its descending sweep', () => {
    const path = chainPath('#(J)')
    expect(path).toBe('M120 361L356 259Q466 639 880 741')
    expect(chainPath('#(㇝)')).toBe(path)
  })
  it('answers null for what is no chain it knows', () => {
    expect(chainPath('#(木)')).toBeNull()
    expect(chainPath('#(-)')).toBeNull()
    expect(chainPath('')).toBeNull()
  })
  it('draws every chain the tables write, inside the square', () => {
    const doc = JSON.parse(gunzipSync(readFileSync(new URL('../data/custom-components.json.gz', import.meta.url))).toString('utf8'))
    for (const row of doc.components.filter(row => row.kind === 'chain')) {
      const d = chainPath(row.text)
      expect(d).not.toBeNull()
      for (const n of d.match(/-?\d+/g).map(Number)) { expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(1000) }
    }
  })
  it('draws the quarter circle whose second letter is b', () => {
    expect(chainPath('#(Qb)')).toBe('M880 120Q880 880 120 880')
  })
  it('draws 乙 inside a stroke chain', () => {
    for (const chain of ['#(丨乙)', '#(-丿𠃍乙)', '#(-丿㇇乙)']) {
      expect(chainPath(chain)).toContain('Q')
      expect(chainStrokes(chain)?.strokes.at(-1)?.stroke).toBe('乙')
    }
  })
})

describe('a stroke chain stroke by stroke', () => {
  it('gives each stroke as written, with its own path in the line\'s square', () => {
    const read = chainStrokes('#(-丨𠃍-一z)')
    expect(read?.closed).toBe(true)
    expect(read?.strokes.map(({ back, stroke, mark }) => [back, stroke, mark])).toEqual([[true, '丨', ''], [false, '𠃍', ''], [true, '一', '']])
    expect(read?.strokes.map(stroke => stroke.d)).toEqual(['M120 880L120 120', 'M120 120L880 120L880 880', 'M880 880L120 880'])
    expect(read?.strokes.map(stroke => stroke.from)).toEqual([[120, 880], [120, 120], [880, 880]])
    expect(read?.strokes.at(-1)?.to).toEqual([120, 880])
  })
  it('keeps a crossing and a break with the stroke they follow', () => {
    expect(chainStrokes('#(-乀x1㇇)')?.strokes.map(stroke => stroke.mark)).toEqual(['x1', ''])
    expect(chainStrokes('#(丨b一-丨)')?.strokes.map(stroke => [stroke.back, stroke.mark])).toEqual([[false, 'b'], [false, ''], [true, '']])
  })
  it('takes letters one stroke of the grammar at a time', () => {
    expect(chainStrokes('#(HPHwg)')?.strokes.map(stroke => stroke.stroke)).toEqual(['H', 'PHwg'])
    expect(chainStrokes('#(HSHwg)')?.strokes.map(stroke => stroke.stroke)).toEqual(['H', 'SHwg'])
    expect(chainStrokes('#(SZ)')?.strokes.map(stroke => stroke.stroke)).toEqual(['S', 'Z'])
    expect(chainStrokes('#(Qa)')?.strokes.map(stroke => stroke.stroke)).toEqual(['Qa'])
  })
  it('joins to the same line as the whole chain', () => {
    for (const chain of ['#(𠃍-一乚)', '#(一-𠃍丨b一-𠃍丨b一)', '#(◟◜◝◞z)', '#(HPHwg)']) {
      const strokes = chainStrokes(chain)?.strokes ?? []
      for (const [index, stroke] of strokes.entries()) if (index) expect(stroke.from).toEqual(strokes[index - 1].to)
      expect(chainPath(chain)?.startsWith(strokes[0].d)).toBe(true)
    }
  })
  it('answers null where the line does', () => {
    for (const text of ['#(木)', '#(-)', '']) expect(chainStrokes(text)).toBeNull()
  })
})

describe('a CHISE entity\'s GlyphWiki name', () => {
  it('moves a variant from prefix to suffix', () => {
    expect(glyphWikiName('CDP-8958')).toBe('cdp-8958')
    expect(glyphWikiName('CDP-i001-8C40')).toBe('cdp-8c40-itaiji-001')
    expect(glyphWikiName('CDP-v005-88CB')).toBe('cdp-88cb-var-005')
    expect(glyphWikiName('U-i001+864D')).toBe('u864d-itaiji-001')
    expect(glyphWikiName('A-U-i001+20B36')).toBe('u20b36-itaiji-001')
    expect(glyphWikiName('U-000244EF')).toBe('u244ef')
    expect(glyphWikiName('UU+5368')).toBe('u5368')
    expect(glyphWikiName('AJ1-14521')).toBe('aj1-14521')
    expect(glyphWikiName('MJ018170')).toBe('jmj-018170')
    expect(glyphWikiName('GT-K00059')).toBe('gt-k00059')
    expect(glyphWikiName('M-30757')).toBe('dkw-30757')
  })
  it('names nothing where the two share no naming', () => {
    for (const name of ['C1-4F7E', 'JSP-5A39', 'HZK07-E671', 'HD-TK-01032130']) expect(glyphWikiName(name)).toBeNull()
  })
})

describe('data/custom-outlines.json.gz', () => {
  const doc = JSON.parse(gunzipSync(readFileSync(new URL('../data/custom-outlines.json.gz', import.meta.url))).toString('utf8'))
  it('names a GlyphWiki glyph for an entity, and has that glyph\'s outline', () => {
    expect(doc.format).toBe('ids-input/custom-outlines')
    expect(doc.names['&CDP-8958;']).toBe('cdp-8958')
    expect(doc.counts.entities).toBe(Object.keys(doc.names).length)
    for (const [entity, name] of Object.entries(doc.names)) {
      expect(glyphWikiName(entity.slice(1, -1))).toBe(name)
      expect(doc.outlines[name]).toMatch(/^M[-\d. LMZCQ]+Z/)
    }
    expect(doc.source.url).toBe('https://glyphwiki.org/')
    expect(doc.source.fetched).toMatch(/^\d{4}-\d\d-\d\d$/)
  })
})
