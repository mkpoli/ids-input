import { describe, expect, it } from 'bun:test'
import { write } from '../src/core/ids.js'
import { chooseVariation, variationFamiliesOfPart } from '../src/core/variation-families.js'

const siFamilies = (part) => variationFamiliesOfPart(part).filter(f => f.occurrence?.kind === 'si')

describe('VR/5DF1 巳/己/已/㔾 variation picker', () => {
  it('offers all four forms for bare 巳, 己, 已, and 㔾', () => {
    for (const [ch, expectedForm] of [['巳', 'si'], ['己', 'ji'], ['已', 'yi'], ['㔾', 'jie']]) {
      const fams = siFamilies(ch)
      expect(fams).toHaveLength(1)
      expect(fams[0].occurrence?.form).toBe(expectedForm)
      expect(fams[0].forms.map(f => f.text)).toEqual(['巳', '己', '已', '㔾'])
      expect(chooseVariation(ch, fams[0], expectedForm)).toBeNull()
      const other = expectedForm === 'si' ? 'ji' : 'si'
      expect(write(chooseVariation(ch, fams[0], other))).toBe(other === 'si' ? '巳' : '己')
    }
  })

  it('selects variants on 卷 and compounds containing 卷 (捲, 倦, 圈, 蜷)', () => {
    const [juanFam] = siFamilies('卷')
    expect(juanFam.occurrence).toMatchObject({ kind: 'si', path: [1], form: 'jie' })
    expect(write(chooseVariation('卷', juanFam, 'ji'))).toBe('⿱龹己')
    expect(write(chooseVariation('卷', juanFam, 'si'))).toBe('⿱龹巳')
    expect(write(chooseVariation('卷', juanFam, 'yi'))).toBe('⿱龹已')

    for (const [host, prefix] of [['捲', '⿰扌'], ['倦', '⿰亻'], ['圈', '⿴囗'], ['蜷', '⿰虫']]) {
      const [fam] = siFamilies(host)
      expect(fam.occurrence).toMatchObject({ kind: 'si', path: [1, 1], form: 'jie' })
      expect(write(chooseVariation(host, fam, 'ji'))).toBe(`${prefix}⿱龹己`)
      expect(write(chooseVariation(host, fam, 'si'))).toBe(`${prefix}⿱龹巳`)
      expect(write(chooseVariation(host, fam, 'yi'))).toBe(`${prefix}⿱龹已`)
    }
  })

  it('addresses multiple 巳/己/已/㔾 occurrences independently in 巽 and 選', () => {
    const fams = siFamilies('巽')
    expect(fams).toHaveLength(2)
    expect(fams.map(f => f.occurrence?.path)).toEqual([[0, 0], [0, 1]])
    const first = chooseVariation('巽', fams[0], 'ji')
    expect(write(first)).toBe('⿱⿰己巳共')
    const secondFams = siFamilies(first)
    expect(write(chooseVariation(first, secondFams[1], 'jie'))).toBe('⿱⿰己㔾共')

    const xuanFams = siFamilies('選')
    expect(xuanFams).toHaveLength(2)
    expect(write(chooseVariation('選', xuanFams[1], 'yi'))).toBe('⿺辶⿱⿰巳已共')
  })
})
