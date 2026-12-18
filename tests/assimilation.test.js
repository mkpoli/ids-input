import { describe, expect, test } from 'bun:test'
import { createSearch } from '../src/core/search.js'
import { assimilationVariants, chooseVariation, variationFamiliesOfPart } from '../src/core/variation-families.js'

describe('cross-script assimilation families', () => {
  test('variationFamiliesOfPart exposes assimilation choices for non-Han components only', () => {
    const tFamilies = variationFamiliesOfPart('T')
    const tFamily = tFamilies.find(f => f.id === 'assimilation/T')
    expect(tFamily?.forms.map(f => f.text)).toEqual(['T', '丅', '丁', 'ㄒ'])
    expect(chooseVariation('T', tFamily, '丅')).toBe('丅')
    expect(chooseVariation('丅', tFamily, 'T')).toBe('T')

    const weFamily = variationFamiliesOfPart('ヱ').find(f => f.id === 'assimilation/ヱ')
    expect(weFamily?.forms.map(f => f.text)).toEqual(['ヱ', '卫'])

    const iFamily = variationFamiliesOfPart('イ').find(f => f.id === 'assimilation/亻')
    expect(iFamily?.forms.map(f => f.text)).toEqual(['亻', 'イ'])

    const toFamily = variationFamiliesOfPart('ト').find(f => f.id === 'assimilation/ト')
    expect(toFamily?.forms.map(f => f.text)).toEqual(['ト', '卜'])

    // Ordinary Han radicals stay quiet in the picker to avoid katakana/Latin noise on pure-Han characters.
    expect(variationFamiliesOfPart('亻').find(f => f.id.startsWith('assimilation/'))).toBeUndefined()
    expect(variationFamiliesOfPart('丨').find(f => f.id.startsWith('assimilation/'))).toBeUndefined()
    expect(variationFamiliesOfPart('丅').find(f => f.id.startsWith('assimilation/'))).toBeUndefined()
  })

  test('Suzhou numerals offer their Han component, which stays quiet itself', () => {
    const family = variationFamiliesOfPart('〸').find(f => f.id === 'assimilation/十')
    expect(family?.forms.map(f => f.text)).toEqual(['十', '〸'])
    expect(variationFamiliesOfPart('十').find(f => f.id.startsWith('assimilation/'))).toBeUndefined()
    expect(assimilationVariants('⿰木〸').map(v => v.sequence)).toEqual(['⿰木〸', '⿰木十'])
    expect(assimilationVariants('⿰木十')).toEqual([])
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

    // Kana query with a search-shapes entry (ヱ → 𠀄) also expands assimilation equivalents (ヱ → 卫).
    const reverseWeiHits = search.search('⿰彳ヱ').hits.map(h => h.char)
    expect(reverseWeiHits).toEqual(['C', 'D'])

    const threeHits = search.search('⿰了他').hits.map(h => h.char)
    expect(threeHits).toEqual(['F', 'E'])

    const toHits = search.search('⿰卜云').hits.map(h => h.char)
    expect(toHits).toEqual(['H', 'G'])

    const reverseToHits = search.search('⿰ト云').hits.map(h => h.char)
    expect(reverseToHits).toEqual(['G', 'H'])
  })

  test('assimilationVariants lists cross-script comparison sequences for non-Han/mixed IDS only', () => {
    expect(assimilationVariants('⿵門T').map(v => v.sequence)).toEqual(['⿵門T', '⿵門丅', '⿵門丁', '⿵門ㄒ'])
    expect(assimilationVariants('⿰木ㄎ').map(v => v.sequence)).toEqual(['⿰木ㄎ', '⿰木丂'])
    expect(assimilationVariants('⿵門T')[0].current).toBe(true)
    expect(assimilationVariants('⿰彳ヱ').map(v => v.sequence)).toEqual(['⿰彳ヱ', '⿰ㄔヱ', '⿰彳卫', '⿰ㄔ卫'])
    expect(assimilationVariants('⿰木ㄦ').map(v => v.sequence)).toEqual(['⿰木ㄦ', '⿰木儿'])
    expect(assimilationVariants('⿹3丶').map(v => v.sequence)).toEqual(['⿹3丶', '⿹了丶'])
    expect(assimilationVariants('⿰ト云').map(v => v.sequence)).toEqual(['⿰ト云', '⿰卜云'])
    expect(assimilationVariants('⿰亻ヱ').map(v => v.sequence)).toEqual(['⿰亻ヱ', '⿰イヱ', '⿰亻卫', '⿰イ卫'])
    // Pure-Han sequences stay quiet in the comparison strip.
    expect(assimilationVariants('⿰丨云')).toEqual([])
    expect(assimilationVariants('⿰亻也')).toEqual([])
    expect(assimilationVariants('⿰木口')).toEqual([])
  })
})
