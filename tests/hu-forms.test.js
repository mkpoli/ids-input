import { expect, test } from 'bun:test'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, ucv7FamiliesFor, ucv7FamilyFor, variationFamiliesOfPart } from '../src/core/variation-families.js'

test('standalone 戶, 户, 戸 expose a 3-form UCV 7 picker and switch cleanly with marks preserved', () => {
  for (const [char, id] of [['戶', 'u6236'], ['户', 'u6237'], ['戸', 'u6238']]) {
    const hu = variationFamiliesOfPart(char).filter(group => group.occurrence?.kind === 'hu')
    expect(hu).toHaveLength(1)
    expect(hu[0].label).toBe('戶 · UCV 7')
    expect(hu[0].ucv).toBe('7')
    expect(hu[0].forms.map(form => form.glyph)).toEqual(['戶', '户', '戸'])
    expect(hu[0].occurrence.form).toBe(id)
    expect(chooseVariation(char, hu[0], id)).toBeNull()
  }
  const marked = '戶\u0301'
  const [family] = variationFamiliesOfPart(marked).filter(group => group.occurrence?.kind === 'hu')
  expect(write(chooseVariation(marked, family, 'u6237'))).toBe('户\u0301')
  expect(write(chooseVariation(marked, family, 'u6238'))).toBe('戸\u0301')
})

test('explicit IDS with two 戶/户/戸 leaves addresses each occurrence independently', () => {
  const base = parse('⿰戶户\u0301', { open: true }).tree
  const groups = variationFamiliesOfPart(base).filter(group => group.occurrence?.kind === 'hu')
  expect(groups).toHaveLength(2)
  expect(groups.map(group => group.occurrence.form)).toEqual(['u6236', 'u6237'])
  const next = chooseVariation(base, groups[1], 'u6238')
  expect(write(next)).toBe('⿰戶戸\u0301')
})

test('ucv7FamilyFor builds a 3-button 戶 / 户 / 戸 grid and merges pure-UCV-7 IVS forms', () => {
  const fang = ucv7FamilyFor('房', [
    { write: '⿸戶方', glyph: 'u6236' },
    { write: '⿸户方', glyph: 'u6237' },
    { write: '⿸戸方', glyph: 'u6238' },
  ], ['房\u{E0101}'])
  expect(fang).not.toBeNull()
  expect(fang.family.label).toBe('戶 · UCV 7')
  expect(fang.family.ucv).toBe('7')
  expect(fang.family.forms.map(f => [f.id, f.glyph, f.text])).toEqual([
    ['u6236', '戶', '房\u{E0101}'],
    ['u6237', '户', '⿸户方'],
    ['u6238', '戸', '房'],
  ])
  expect([...fang.absorbed]).toEqual(['房\u{E0101}'])
  expect(write(chooseVariation('房', fang.family, 'u6236'))).toBe('房\u{E0101}')

  const bian = ucv7FamilyFor('扁', [
    { write: '⿸户冊', glyph: 'u6237' },
    { write: '⿸戸冊', glyph: 'u6238' },
  ], ['扁\u{E0100}'])
  expect(bian.family.forms.map(f => [f.id, f.glyph, f.text])).toEqual([
    ['u6236', '戶', '扁'],
    ['u6237', '户', '⿸户冊'],
    ['u6238', '戸', '扁\u{E0100}'],
  ])
  expect([...bian.absorbed]).toEqual(['扁\u{E0100}'])
  expect(write(chooseVariation('扁', bian.family, 'u6237'))).toBe('⿸户冊')
  expect(write(chooseVariation('扁', bian.family, 'u6238'))).toBe('扁\u{E0100}')
})

test('marked leaves in explicit IDS match UCV 7 and preserve their own marks when replaced', () => {
  const base = parse('⿰戶\u302E户', { open: true }).tree
  const groups = variationFamiliesOfPart(base).filter(group => group.occurrence?.kind === 'hu')
  expect(groups).toHaveLength(2)
  expect(groups.map(group => group.occurrence.form)).toEqual(['u6236', 'u6237'])
  expect(write(chooseVariation(base, groups[0], 'u6238'))).toBe('⿰戸\u302E户')
})

test('ucv7FamiliesFor keeps separate occurrence grids when an encoded host has multiple UCV 7 leaves (𢨯)', () => {
  const { families } = ucv7FamiliesFor('𢨯', [
    { write: '⿰戶户', glyph: 'u6236' },
    { write: '⿰戸户', glyph: 'u6238' },
    { write: '⿰户戶', glyph: 'u6236' },
    { write: '⿰户戸', glyph: 'u6238' },
  ])
  expect(families).toHaveLength(2)
  expect(families[0].forms.map(f => [f.id, f.text])).toEqual([
    ['u6236', '⿰戶户'],
    ['u6237', '𢨯'],
    ['u6238', '⿰戸户'],
  ])
  expect(families[1].forms.map(f => [f.id, f.text])).toEqual([
    ['u6236', '⿰户戶'],
    ['u6237', '𢨯'],
    ['u6238', '⿰户戸'],
  ])
})
