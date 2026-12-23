import { expect, test } from 'bun:test'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, variationFamiliesOfPart, xiaoOccurrences } from '../src/core/variation-families.js'

test('standalone 小 and 𡭔 expose a 2-form hooked/hookless picker with outlines', () => {
  for (const [part, expectedForm] of [['小', 'small'], ['𡭔', 'straight']]) {
    const groups = variationFamiliesOfPart(part).filter(group => group.occurrence?.kind === 'xiao')
    expect(groups).toHaveLength(1)
    expect(groups[0].label).toBe('小')
    expect(groups[0].forms.map(f => f.id)).toEqual(['small', 'straight'])
    expect(groups[0].forms.map(f => f.text)).toEqual(['小', '𡭔'])
    expect(groups[0].forms.every(f => Boolean(f.outline?.d))).toBe(true)
    expect(groups[0].occurrence.form).toBe(expectedForm)
  }
})

test('switching between 小 and 𡭔 preserves marks and handles top, bottom, side, and enclosed sites', () => {
  const base = '𡭔\u0301'
  const [fam] = variationFamiliesOfPart(base).filter(g => g.occurrence?.kind === 'xiao')
  expect(chooseVariation(base, fam, 'straight')).toBeNull()
  const hooked = chooseVariation(base, fam, 'small')
  expect(write(hooked)).toBe('小\u0301')

  const shang = parse('⿱𡭔冋', { open: true }).tree
  const [shangFam] = variationFamiliesOfPart(shang).filter(g => g.occurrence?.kind === 'xiao')
  expect(shangFam.occurrence.path).toEqual([0])
  expect(shangFam.occurrence.form).toBe('straight')
  expect(write(chooseVariation(shang, shangFam, 'small'))).toBe('⿱小冋')

  const jing = parse('⿳亠口小', { open: true }).tree
  const [jingFam] = variationFamiliesOfPart(jing).filter(g => g.occurrence?.kind === 'xiao')
  expect(jingFam.occurrence.path).toEqual([2])
  expect(write(chooseVariation(jing, jingFam, 'straight'))).toBe('⿳亠口𡭔')

  const enclosed = parse('⿴囗小', { open: true }).tree
  const [encFam] = variationFamiliesOfPart(enclosed).filter(g => g.occurrence?.kind === 'xiao')
  expect(encFam.occurrence.path).toEqual([1])
  expect(write(chooseVariation(enclosed, encFam, 'straight'))).toBe('⿴囗𡭔')
})

test('compound hosts with multiple 小/𡭔 occurrences expose each independently', () => {
  const tree = parse('⿱𡭔⿰小小', { open: true }).tree
  expect(xiaoOccurrences(tree)).toEqual([
    { path: [0], form: 'straight' },
    { path: [1, 0], form: 'small' },
    { path: [1, 1], form: 'small' },
  ])
  const groups = variationFamiliesOfPart(tree).filter(g => g.occurrence?.kind === 'xiao')
  expect(groups).toHaveLength(3)
  const first = chooseVariation(tree, groups[0], 'small')
  expect(write(first)).toBe('⿱小⿰小小')
  const secondGroups = variationFamiliesOfPart(first).filter(g => g.occurrence?.kind === 'xiao')
  expect(write(chooseVariation(first, secondGroups[2], 'straight'))).toBe('⿱小⿰小𡭔')
})

test('silk hosts (糸/糹) keep their 3-form UCV 46 picker without a duplicate xiao picker', () => {
  for (const seq of ['糸', '糹', '⿱幺小', '⿱幺𡭔']) {
    const part = parse(seq, { open: true }).tree
    const families = variationFamiliesOfPart(part)
    expect(families.filter(g => g.occurrence?.kind === 'silk')).toHaveLength(1)
    expect(families.filter(g => g.occurrence?.kind === 'xiao')).toHaveLength(0)
  }
})
