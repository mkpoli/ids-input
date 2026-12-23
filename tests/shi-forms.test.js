import { expect, it } from 'bun:test'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, shiOccurrences, shiOutline, variationFamiliesOfPart } from '../src/core/variation-families.js'

it('detects 礻, ⺭, VR-793B entities, and IDS aliases for dot, vertical, and bar', () => {
  expect(shiOccurrences('礻')).toEqual([{ path: [], form: null }])
  expect(shiOccurrences('⺭')).toEqual([{ path: [], form: null }])
  expect(shiOccurrences('&VR-793B-01;')).toEqual([{ path: [], form: 'dot' }])
  expect(shiOccurrences('&VR-793B-03;')).toEqual([{ path: [], form: 'vertical' }])
  expect(shiOccurrences('&VR-793B-02;')).toEqual([{ path: [], form: 'bar' }])
  expect(shiOccurrences(parse('⿱丶⿸㇇卜').tree)).toEqual([{ path: [], form: 'dot' }])
  expect(shiOccurrences(parse('⿱丨⿸㇇卜').tree)).toEqual([{ path: [], form: 'vertical' }])
  expect(shiOccurrences(parse('⿱一⿸㇇卜').tree)).toEqual([{ path: [], form: 'bar' }])
  expect(shiOccurrences(parse('⿰礻土').tree)).toEqual([{ path: [0], form: null }])
  expect(shiOccurrences(parse('⿰&VR-793B-03;土').tree)).toEqual([{ path: [0], form: 'vertical' }])
  expect(shiOccurrences(parse('⿰⿱一⿸㇇卜土').tree)).toEqual([{ path: [0], form: 'bar' }])
})

it('exposes the 3-form dot/vertical/bar picker with distinct outlines and switches cleanly', () => {
  const part = parse('⿰礻土').tree
  const family = variationFamiliesOfPart(part).find(f => f.occurrence?.kind === 'shi')
  expect(family).toBeDefined()
  expect(family.forms.map(f => f.id)).toEqual(['dot', 'vertical', 'bar'])
  const paths = family.forms.map(f => f.outline?.d)
  expect(paths.every(Boolean)).toBe(true)
  expect(new Set(paths).size).toBe(3)

  const toVert = chooseVariation(part, family, 'vertical')
  expect(write(toVert)).toBe('⿰&VR-793B-03;土')

  const vertFamily = variationFamiliesOfPart(toVert).find(f => f.occurrence?.kind === 'shi')
  expect(vertFamily.occurrence.form).toBe('vertical')
  const toBar = chooseVariation(toVert, vertFamily, 'bar')
  expect(write(toBar)).toBe('⿰&VR-793B-02;土')

  const barFamily = variationFamiliesOfPart(toBar).find(f => f.occurrence?.kind === 'shi')
  expect(barFamily.occurrence.form).toBe('bar')
  const toDot = chooseVariation(toBar, barFamily, 'dot')
  expect(write(toDot)).toBe('⿰&VR-793B-01;土')

  const dotFamily = variationFamiliesOfPart(toDot).find(f => f.occurrence?.kind === 'shi')
  expect(dotFamily.occurrence.form).toBe('dot')
  const toPlain = chooseVariation(toDot, dotFamily, null)
  expect(write(toPlain)).toBe('⿰礻土')
})

it('returns fallback SVG outlines for VR-793B entities and null otherwise', () => {
  expect(shiOutline('&VR-793B-01;')?.d).toBeTruthy()
  expect(shiOutline('&VR-793B-02;')?.d).toBeTruthy()
  expect(shiOutline('&VR-793B-03;')?.d).toBeTruthy()
  expect(new Set([shiOutline('&VR-793B-01;')?.d, shiOutline('&VR-793B-02;')?.d, shiOutline('&VR-793B-03;')?.d]).size).toBe(3)
  expect(shiOutline('礻')).toBeNull()
})
