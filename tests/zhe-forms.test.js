import { expect, test } from 'bun:test'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, variationFamiliesOfPart, zheOccurrences } from '../src/core/variation-families.js'

test('all 者 / 者 spellings expose a 2-form UCV 241 picker with plain/dotted active state', () => {
  const cases = [
    ['者', 'plain'],
    ['者\u{E0100}', 'plain'],
    ['者\u{E0102}', 'plain'],
    ['者', 'plain'],
    ['者\uFE01', 'plain'],
    ['者', 'dotted'],
    ['\u{2F97A}', 'dotted'],
    ['者\uFE00', 'dotted'],
    ['者\uFE02', 'dotted'],
    ['者\u{E0101}', 'dotted'],
    ['者\u{E0103}', 'dotted'],
  ]
  for (const [part, expectedForm] of cases) {
    const zhe = variationFamiliesOfPart(part).filter(group => group.occurrence?.kind === 'zhe')
    expect(zhe).toHaveLength(1)
    expect(zhe[0].label).toBe('者 · UCV 241')
    expect(zhe[0].ucv).toBe('241')
    expect(zhe[0].forms.map(f => f.id)).toEqual(['plain', 'dotted'])
    expect(zhe[0].forms.map(f => f.glyph)).toEqual(['者', '者'])
    expect(zhe[0].occurrence.form).toBe(expectedForm)
  }
})

test('switching between 者 and 者󠄁 preserves marks and handles ⿻者丶', () => {
  const base = '者\u0301'
  const [family] = variationFamiliesOfPart(base).filter(g => g.occurrence?.kind === 'zhe')
  expect(chooseVariation(base, family, 'plain')).toBeNull()

  const asDotted = chooseVariation(base, family, 'dotted')
  expect(write(asDotted)).toBe('者\u{E0101}\u0301')

  const [dottedFam] = variationFamiliesOfPart(asDotted).filter(g => g.occurrence?.kind === 'zhe')
  expect(dottedFam.occurrence.form).toBe('dotted')

  const backToPlain = chooseVariation(asDotted, dottedFam, 'plain')
  expect(write(backToPlain)).toBe('者\u0301')

  const overlayNode = parse('⿻者丶', { open: true }).tree
  const [overlayFam] = variationFamiliesOfPart(overlayNode).filter(g => g.occurrence?.kind === 'zhe')
  expect(overlayFam.occurrence.form).toBe('dotted')
  expect(write(chooseVariation(overlayNode, overlayFam, 'plain'))).toBe('者')

  const splitPlain = parse('⿱耂日', { open: true }).tree
  const [splitPlainFam] = variationFamiliesOfPart(splitPlain).filter(g => g.occurrence?.kind === 'zhe')
  expect(splitPlainFam.occurrence.form).toBe('plain')
  expect(write(chooseVariation(splitPlain, splitPlainFam, 'dotted'))).toBe('者\u{E0101}')

  const splitDotted = parse('⿻⿱耂日丶', { open: true }).tree
  const [splitDottedFam] = variationFamiliesOfPart(splitDotted).filter(g => g.occurrence?.kind === 'zhe')
  expect(splitDottedFam.occurrence.form).toBe('dotted')
  expect(write(chooseVariation(splitDotted, splitDottedFam, 'plain'))).toBe('者')
})

test('encoded 者-family host characters and compatibility ideographs expose UCV 241 and rewrite cleanly', () => {
  for (const [host, expectedForm, targetForm, expectedWrite] of [
    ['啫', 'plain', 'dotted', '⿰口者\u{E0101}'],
    ['琽', 'plain', 'dotted', '⿰𤣩者\u{E0101}'],
    ['蝫', 'plain', 'dotted', '⿰虫者\u{E0101}'],
    ['諸', 'plain', 'dotted', '⿰訁者\u{E0101}'],
    ['諸', 'dotted', 'plain', '⿰訁者'],
    ['諸\uFE00', 'dotted', 'plain', '⿰訁者'],
    ['都', 'plain', 'dotted', '⿰者\u{E0101}阝'],
    ['暑', 'plain', 'dotted', '⿱日者\u{E0101}'],
    ['儲', 'plain', 'dotted', '⿰亻⿰訁者\u{E0101}'],
    ['曙', 'plain', 'dotted', '⿰日⿱罒者\u{E0101}'],
  ]) {
    const groups = variationFamiliesOfPart(host).filter(g => g.occurrence?.kind === 'zhe')
    expect(groups).toHaveLength(1)
    expect(groups[0].occurrence.form).toBe(expectedForm)
    const updated = chooseVariation(host, groups[0], targetForm)
    expect(write(updated)).toBe(expectedWrite)
  }
})

test('compound subtrees expose each 者 occurrence independently', () => {
  const tree = parse('⿰啫蝫', { open: true }).tree
  const sites = zheOccurrences(tree)
  expect(sites).toHaveLength(2)
  expect(sites.map(s => s.path)).toEqual([[0, 1], [1, 1]])

  const groups = variationFamiliesOfPart(tree).filter(g => g.occurrence?.kind === 'zhe')
  const first = chooseVariation(tree, groups[0], 'dotted')
  expect(write(first)).toBe('⿰⿰口者\u{E0101}蝫')

  const secondGroups = variationFamiliesOfPart(first).filter(g => g.occurrence?.kind === 'zhe')
  const both = chooseVariation(first, secondGroups[1], 'dotted')
  expect(write(both)).toBe('⿰⿰口者\u{E0101}⿰虫者\u{E0101}')
})
