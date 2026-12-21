import { expect, test } from 'bun:test'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, ucv7FamilyFor, variationFamiliesOfPart } from '../src/core/variation-families.js'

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

test('ucv7FamilyFor builds a 3-button 戶 / 户 / 戸 grid for encoded hosts', () => {
  const fam = ucv7FamilyFor('扁', [
    { write: '⿸户冊', glyph: 'u6237' },
    { write: '⿸戸冊', glyph: 'u6238' },
  ])
  expect(fam.label).toBe('戶 · UCV 7')
  expect(fam.ucv).toBe('7')
  expect(fam.forms.map(f => [f.id, f.glyph, f.text])).toEqual([
    ['u6236', '戶', '扁'],
    ['u6237', '户', '⿸户冊'],
    ['u6238', '戸', '⿸戸冊'],
  ])
  expect(write(chooseVariation('扁', fam, 'u6238'))).toBe('⿸戸冊')
})
