import { expect, test } from 'bun:test'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, ucv408FamilyFor, variationFamiliesOfPart } from '../src/core/variation-families.js'

test('standalone 糹 and 糸 expose a 3-form VR/7CF9 picker with outlines and matching subject', () => {
  for (const [char, subject] of [['糹', '糹'], ['糸', '糸']]) {
    const silk = variationFamiliesOfPart(char).filter(group => group.occurrence?.kind === 'silk')
    expect(silk).toHaveLength(1)
    expect(silk[0].label).toBe('小 · UCV 46')
    expect(silk[0].ucv).toBe('46')
    expect(silk[0].subjects).toEqual([subject])
    expect(silk[0].forms.map(form => form.id)).toEqual(['small', 'straight', 'dots'])
    expect(silk[0].forms.every(form => Boolean(form.outline?.d))).toBe(true)
    expect(silk[0].occurrence.form).toBeNull()
  }
})

test('a host with two silk bottoms exposes both, preserves sibling and marks, and resets cleanly', () => {
  const base = parse('⿰水絲\u0301', { open: true }).tree
  const groups = variationFamiliesOfPart(base).filter(group => group.occurrence?.kind === 'silk')
  expect(groups).toHaveLength(2)
  expect(groups.map(group => group.subjects)).toEqual([['糹'], ['糸']])
  const picked = chooseVariation(base, groups[1], 'dots')
  expect(write(picked)).toBe('⿰水⿰糹⿱幺&VR-7CF9-03;\u0301')
  const next = variationFamiliesOfPart(picked).filter(group => group.occurrence?.kind === 'silk')
  expect(next.map(group => group.occurrence.form)).toEqual([null, 'dots'])
  expect(chooseVariation(picked, next[1], 'dots')).toBeNull()
  expect(write(chooseVariation(picked, next[1], null))).toBe('⿰水⿰糹⿱幺小\u0301')
})

test('VR/7CF9 bottom choices commute with VR/5E7A 幺 choices on the same host', () => {
  const base = parse('紅', { open: true }).tree
  const yao1 = variationFamiliesOfPart(base).find(group => group.occurrence?.kind === 'yao')
  const silk1 = variationFamiliesOfPart(base).find(group => group.occurrence?.kind === 'silk')
  expect(yao1).toBeDefined()
  expect(silk1).toBeDefined()

  const a = chooseVariation(base, yao1, 'returning')
  const silkAfterYao = variationFamiliesOfPart(a).find(group => group.occurrence?.kind === 'silk')
  const ab = chooseVariation(a, silkAfterYao, 'straight')

  const b = chooseVariation(base, silk1, 'straight')
  const yaoAfterSilk = variationFamiliesOfPart(b).find(group => group.occurrence?.kind === 'yao')
  const ba = chooseVariation(b, yaoAfterSilk, 'returning')

  expect(write(ab)).toBe(write(ba))
  expect(write(ab)).toBe('⿰⿱&VR-5E7A-03;&VR-7CF9-02;工')
})

test('ucv408FamilyFor builds a 2-button 工 / 工󠄁 grid with outlines', () => {
  const fam = ucv408FamilyFor('紅', '⿰糹工\u{E0101}')
  expect(fam.label).toBe('工 · UCV 408')
  expect(fam.ucv).toBe('408')
  expect(fam.forms.map(f => f.id)).toEqual(['u5de5', 'aj1-13763'])
  expect(fam.forms.every(f => Boolean(f.outline?.d))).toBe(true)
  expect(write(chooseVariation('紅', fam, 'aj1-13763'))).toBe('⿰糹工\u{E0101}')
})
