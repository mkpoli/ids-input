import { describe, expect, test } from 'bun:test'
import { createSearch } from '../src/core/search.js'
import { chooseVariation, variationFamiliesOfPart } from '../src/core/variation-families.js'

describe('cross-script assimilation families', () => {
  test('variationFamiliesOfPart exposes assimilation choices for mixed-script components', () => {
    const tFamilies = variationFamiliesOfPart('T')
    const tFamily = tFamilies.find(f => f.id === 'assimilation/T')
    expect(tFamily?.forms.map(f => f.text)).toEqual(['T', '丅', '丁'])
    expect(chooseVariation('T', tFamily, '丅')).toBe('丅')
    expect(chooseVariation('丅', tFamily, 'T')).toBe('T')

    const weFamily = variationFamiliesOfPart('ヱ').find(f => f.id === 'assimilation/ヱ')
    expect(weFamily?.forms.map(f => f.text)).toEqual(['ヱ', '卫'])

    const chiFamily = variationFamiliesOfPart('彳').find(f => f.id === 'assimilation/彳')
    expect(chiFamily?.forms.map(f => f.text)).toEqual(['彳', 'イ'])

    const gunFamily = variationFamiliesOfPart('丨').find(f => f.id === 'assimilation/丨')
    expect(gunFamily?.forms.map(f => f.text)).toEqual(['丨', 'ト'])
  })

  test('search expands assimilation equivalents while ranking literal matches ahead', () => {
    const table = new Map([
      ['A', ['⿵門T']],
      ['B', ['⿵門丅']],
      ['C', ['⿰彳ヱ']],
      ['D', ['⿰彳卫']],
      ['E', ['⿰3他']],
      ['F', ['⿰了他']],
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
  })
})
