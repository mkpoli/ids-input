import { describe, expect, test } from 'bun:test'
import { createSearch } from '../src/core/search.js'
import { assimilationVariants, chooseVariation, variationFamiliesOfPart } from '../src/core/variation-families.js'

describe('cross-script assimilation families', () => {
  test('variationFamiliesOfPart exposes assimilation choices for mixed-script components', () => {
    const tFamilies = variationFamiliesOfPart('T')
    const tFamily = tFamilies.find(f => f.id === 'assimilation/T')
    expect(tFamily?.forms.map(f => f.text)).toEqual(['T', '丅', '丁'])
    expect(chooseVariation('T', tFamily, '丅')).toBe('丅')
    expect(chooseVariation('丅', tFamily, 'T')).toBe('T')

    const weFamily = variationFamiliesOfPart('ヱ').find(f => f.id === 'assimilation/ヱ')
    expect(weFamily?.forms.map(f => f.text)).toEqual(['ヱ', '卫'])

    const renFamily = variationFamiliesOfPart('亻').find(f => f.id === 'assimilation/亻')
    expect(renFamily?.forms.map(f => f.text)).toEqual(['亻', 'イ'])

    const toFamily = variationFamiliesOfPart('丨').find(f => f.id === 'assimilation/ト')
    expect(toFamily?.forms.map(f => f.text)).toEqual(['ト', '卜', '丨'])
  })

  test('search expands assimilation equivalents while ranking literal matches ahead', () => {
    const table = new Map([
      ['A', ['⿵門T']],
      ['B', ['⿵門丅']],
      ['C', ['⿰彳ヱ']],
      ['D', ['⿰彳卫']],
      ['E', ['⿰3他']],
      ['F', ['⿰了他']],
      ['G', ['⿰ト云']],
      ['H', ['⿰卜云']],
      ['I', ['⿰丨云']],
    ])
    const search = createSearch(table)

    const tHits = search.search('⿵門T').hits.map(h => h.char)
    expect(tHits).toEqual(['A', 'B'])

    const hanHits = search.search('⿵門丅').hits.map(h => h.char)
    expect(hanHits).toEqual(['B', 'A'])

    const weiHits = search.search('⿰彳卫').hits.map(h => h.char)
    expect(weiHits).toEqual(['D', 'C'])

    const threeHits = search.search('⿰了他').hits.map(h => h.char)
    expect(threeHits).toEqual(['F', 'E'])

    const toHits = search.search('⿰卜云').hits.map(h => h.char)
    expect(toHits[0]).toBe('H')
    expect(new Set(toHits)).toEqual(new Set(['G', 'H', 'I']))
  })

  test('assimilationVariants lists cross-script comparison sequences with current first', () => {
    expect(assimilationVariants('⿵門T').map(v => v.sequence)).toEqual(['⿵門T', '⿵門丅', '⿵門丁'])
    expect(assimilationVariants('⿵門T')[0].current).toBe(true)
    expect(assimilationVariants('⿰彳ヱ').map(v => v.sequence)).toEqual(['⿰彳ヱ', '⿰彳卫'])
    expect(assimilationVariants('⿹3丶').map(v => v.sequence)).toEqual(['⿹3丶', '⿹了丶'])
    expect(assimilationVariants('⿰丨云').map(v => v.sequence)).toEqual(['⿰丨云', '⿰ト云', '⿰卜云'])
    expect(assimilationVariants('⿰亻ヱ').map(v => v.sequence)).toEqual(['⿰亻ヱ', '⿰イヱ', '⿰亻卫', '⿰イ卫'])
    expect(assimilationVariants('⿰木口')).toEqual([])
  })
})
