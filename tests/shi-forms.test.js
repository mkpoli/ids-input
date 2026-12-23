import { expect, it } from 'bun:test'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, shiOccurrences, shiOutline, variationFamiliesOfPart } from '../src/core/variation-families.js'

it('detects 礻, ⺭, 衤, VR-793B/VR-8864 entities, and IDS aliases for dot, vertical, and bar', () => {
  expect(shiOccurrences('礻')).toEqual([{ path: [], radical: '礻', form: null }])
  expect(shiOccurrences('⺭')).toEqual([{ path: [], radical: '礻', form: null }])
  expect(shiOccurrences('&VR-793B-01;')).toEqual([{ path: [], radical: '礻', form: 'dot' }])
  expect(shiOccurrences('&VR-793B-03;')).toEqual([{ path: [], radical: '礻', form: 'vertical' }])
  expect(shiOccurrences('&VR-793B-02;')).toEqual([{ path: [], radical: '礻', form: 'bar' }])
  expect(shiOccurrences(parse('⿱丶⿸㇇卜').tree)).toEqual([{ path: [], radical: '礻', form: 'dot' }])
  expect(shiOccurrences(parse('⿱丨⿸㇇卜').tree)).toEqual([{ path: [], radical: '礻', form: 'vertical' }])
  expect(shiOccurrences(parse('⿱一⿸㇇卜').tree)).toEqual([{ path: [], radical: '礻', form: 'bar' }])
  expect(shiOccurrences('衤')).toEqual([{ path: [], radical: '衤', form: null }])
  expect(shiOccurrences('&VR-8864-01;')).toEqual([{ path: [], radical: '衤', form: 'dot' }])
  expect(shiOccurrences('&VR-8864-03;')).toEqual([{ path: [], radical: '衤', form: 'vertical' }])
  expect(shiOccurrences('&VR-8864-02;')).toEqual([{ path: [], radical: '衤', form: 'bar' }])
  expect(shiOccurrences(parse('⿰礻土').tree)).toEqual([{ path: [0], radical: '礻', form: null }])
  expect(shiOccurrences(parse('⿰衤刀').tree)).toEqual([{ path: [0], radical: '衤', form: null }])
})

it('exposes the 3-form dot/vertical/bar picker for both 礻 and 衤', () => {
  for (const [ids, plain, dot, vert, bar] of [
    ['⿰礻土', '⿰礻土', '⿰&VR-793B-01;土', '⿰&VR-793B-03;土', '⿰&VR-793B-02;土'],
    ['⿰衤刀', '⿰衤刀', '⿰&VR-8864-01;刀', '⿰&VR-8864-03;刀', '⿰&VR-8864-02;刀'],
  ]) {
    const part = parse(ids).tree
    const family = variationFamiliesOfPart(part).find(f => f.occurrence?.kind === 'shi')
    expect(family).toBeDefined()
    expect(family.forms.map(f => f.id)).toEqual(['dot', 'vertical', 'bar'])
    const paths = family.forms.map(f => f.outline?.d)
    expect(paths.every(Boolean)).toBe(true)
    expect(new Set(paths).size).toBe(3)

    const toVert = chooseVariation(part, family, 'vertical')
    expect(write(toVert)).toBe(vert)

    const vertFamily = variationFamiliesOfPart(toVert).find(f => f.occurrence?.kind === 'shi')
    expect(vertFamily.occurrence.form).toBe('vertical')
    const toBar = chooseVariation(toVert, vertFamily, 'bar')
    expect(write(toBar)).toBe(bar)

    const barFamily = variationFamiliesOfPart(toBar).find(f => f.occurrence?.kind === 'shi')
    expect(barFamily.occurrence.form).toBe('bar')
    const toDot = chooseVariation(toBar, barFamily, 'dot')
    expect(write(toDot)).toBe(dot)

    const dotFamily = variationFamiliesOfPart(toDot).find(f => f.occurrence?.kind === 'shi')
    expect(dotFamily.occurrence.form).toBe('dot')
    const toPlain = chooseVariation(toDot, dotFamily, null)
    expect(write(toPlain)).toBe(plain)
  }
})

it('returns fallback SVG outlines for VR-793B and VR-8864 entities and null otherwise', () => {
  for (const group of [
    ['&VR-793B-01;', '&VR-793B-02;', '&VR-793B-03;'],
    ['&VR-8864-01;', '&VR-8864-02;', '&VR-8864-03;'],
  ]) {
    const ds = group.map(e => shiOutline(e)?.d)
    expect(ds.every(Boolean)).toBe(true)
    expect(new Set(ds).size).toBe(3)
  }
  expect(shiOutline('礻')).toBeNull()
  expect(shiOutline('衤')).toBeNull()
})
