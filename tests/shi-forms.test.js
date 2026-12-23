import { expect, it } from 'bun:test'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, shiOccurrences, variationFamiliesOfPart } from '../src/core/variation-families.js'

it('detects 礻, ⺭, &VR-793B-01;, &VR-793B-02;, and ⿱一⿸㇇卜 sites', () => {
  expect(shiOccurrences('礻')).toEqual([{ path: [], form: null }])
  expect(shiOccurrences('⺭')).toEqual([{ path: [], form: null }])
  expect(shiOccurrences('&VR-793B-01;')).toEqual([{ path: [], form: 'dot' }])
  expect(shiOccurrences('&VR-793B-02;')).toEqual([{ path: [], form: 'bar' }])
  expect(shiOccurrences(parse('⿱一⿸㇇卜').tree)).toEqual([{ path: [], form: 'bar' }])
  expect(shiOccurrences(parse('⿰礻土').tree)).toEqual([{ path: [0], form: null }])
  expect(shiOccurrences(parse('⿰&VR-793B-02;土').tree)).toEqual([{ path: [0], form: 'bar' }])
  expect(shiOccurrences(parse('⿰⿱一⿸㇇卜土').tree)).toEqual([{ path: [0], form: 'bar' }])
})

it('exposes the 2-form dot/bar variation family and switches between forms and plain 礻', () => {
  const part = parse('⿰礻土').tree
  const family = variationFamiliesOfPart(part).find(f => f.occurrence?.kind === 'shi')
  expect(family).toBeDefined()
  expect(family.forms.map(f => f.id)).toEqual(['dot', 'bar'])
  expect(family.forms.every(f => f.outline?.d)).toBe(true)
  expect(family.forms[0].outline.d).not.toBe(family.forms[1].outline.d)

  const toBar = chooseVariation(part, family, 'bar')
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

it('switches ⿱一⿸㇇卜 back to &VR-793B-01; or plain 礻', () => {
  const part = parse('⿰⿱一⿸㇇卜土').tree
  const family = variationFamiliesOfPart(part).find(f => f.occurrence?.kind === 'shi')
  expect(family?.occurrence?.form).toBe('bar')
  expect(write(chooseVariation(part, family, 'dot'))).toBe('⿰&VR-793B-01;土')
  expect(write(chooseVariation(part, family, null))).toBe('⿰礻土')
})
