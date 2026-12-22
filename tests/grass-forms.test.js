import { expect, test } from 'bun:test'
import { grassIVS } from '@han-compose/composer/variants'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, grassOccurrences, variationFamiliesOfPart } from '../src/core/variation-families.js'

test('all grass spellings expose a 3-form UCV 152 picker with connected/split/inward active state', () => {
  const cases = [
    ['艹', 'connected'],
    ['⺾', 'connected'],
    [grassIVS.connected, 'connected'],
    ['⺿', 'split'],
    ['艹', 'split'],
    ['艹\uFE01', 'split'],
    [grassIVS.split, 'split'],
    ['⻀', 'inward'],
    ['艹', 'inward'],
    ['艹\uFE00', 'inward'],
    [grassIVS.inward, 'inward'],
    ['卝', 'inward'],
  ]
  for (const [part, expectedForm] of cases) {
    const grass = variationFamiliesOfPart(part).filter(group => group.occurrence?.kind === 'grass')
    expect(grass).toHaveLength(1)
    expect(grass[0].label).toBe('艹 · UCV 152')
    expect(grass[0].ucv).toBe('152')
    expect(grass[0].forms.map(f => f.id)).toEqual(['connected', 'split', 'inward'])
    expect(grass[0].forms.map(f => f.glyph)).toEqual(['艹', '⺿', '⻀'])
    expect(grass[0].occurrence.form).toBe(expectedForm)
  }
})

test('switching between 艹, 十十 (⺿), and TT (⻀) preserves marks and resets cleanly', () => {
  const base = '艹\u0301'
  const [family] = variationFamiliesOfPart(base).filter(g => g.occurrence?.kind === 'grass')
  expect(chooseVariation(base, family, 'connected')).toBeNull()

  const asSplit = chooseVariation(base, family, 'split')
  expect(write(asSplit)).toBe(`${grassIVS.split}\u0301`)

  const [splitFam] = variationFamiliesOfPart(asSplit).filter(g => g.occurrence?.kind === 'grass')
  expect(splitFam.occurrence.form).toBe('split')

  const asInward = chooseVariation(asSplit, splitFam, 'inward')
  expect(write(asInward)).toBe(`${grassIVS.inward}\u0301`)

  const [inwardFam] = variationFamiliesOfPart(asInward).filter(g => g.occurrence?.kind === 'grass')
  expect(inwardFam.occurrence.form).toBe('inward')

  const asConnected = chooseVariation(asInward, inwardFam, 'connected')
  expect(write(asConnected)).toBe(`${grassIVS.connected}\u0301`)

  const asPlain = chooseVariation(asInward, inwardFam, null)
  expect(write(asPlain)).toBe('艹\u0301')
})

test('⿰十十 at top position is recognized as split grass and converts cleanly to 艹 / ⺿ / ⻀', () => {
  const splitNode = parse('⿰十十', { open: true }).tree
  expect(grassOccurrences(splitNode, 'left')).toEqual([])
  expect(grassOccurrences(splitNode)).toEqual([])

  const [topFam] = variationFamiliesOfPart(splitNode, undefined, { place: 'top' }).filter(g => g.occurrence?.kind === 'grass')
  expect(topFam.occurrence.form).toBe('split')
  expect(write(chooseVariation(splitNode, topFam, 'inward'))).toBe(grassIVS.inward)
  expect(write(chooseVariation(splitNode, topFam, 'connected'))).toBe(grassIVS.connected)
})

test('compound subtrees expose each grass occurrence and preserve siblings and marks', () => {
  const tree = parse('⿰⿱艹早⿱⿰十十木', { open: true }).tree
  const groups = variationFamiliesOfPart(tree).filter(g => g.occurrence?.kind === 'grass')
  expect(groups).toHaveLength(2)
  expect(groups.map(g => g.occurrence.path)).toEqual([[0, 0], [1, 0]])
  expect(groups.map(g => g.occurrence.form)).toEqual(['connected', 'split'])

  const first = chooseVariation(tree, groups[0], 'split')
  expect(write(first)).toBe(`⿰⿱${grassIVS.split}早⿱⿰十十木`)

  const secondGroups = variationFamiliesOfPart(first).filter(g => g.occurrence?.kind === 'grass')
  const both = chooseVariation(first, secondGroups[1], 'inward')
  expect(write(both)).toBe(`⿰⿱${grassIVS.split}早⿱${grassIVS.inward}木`)
})
