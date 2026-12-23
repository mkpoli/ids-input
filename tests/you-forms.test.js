import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createCustomComponents } from '../src/core/custom-components.js'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, variationFamiliesOfPart, youOccurrences, youOutline } from '../src/core/variation-families.js'

test('standalone 又 and hooked #(-㇝x1㇇) expose a 2-form plain/hooked picker with outlines', () => {
  for (const [part, expectedForm] of [['又', 'plain'], ['#(-㇝x1㇇)', 'hooked'], ['#(㇝㇇^,0x1)', 'hooked'], ['&X-01992;', 'hooked']]) {
    const groups = variationFamiliesOfPart(part).filter(group => group.occurrence?.kind === 'you')
    expect(groups).toHaveLength(1)
    expect(groups[0].label).toBe('又')
    expect(groups[0].forms.map(f => f.id)).toEqual(['plain', 'hooked'])
    expect(groups[0].forms.map(f => f.text)).toEqual(['又', '#(-㇝x1㇇)'])
    expect(groups[0].forms.every(f => Boolean(f.outline?.d))).toBe(true)
    expect(groups[0].occurrence.form).toBe(expectedForm)
  }
})

test('switching between plain 又 and hooked #(-㇝x1㇇) preserves marks and handles nested positions', () => {
  const base = '又\u0301'
  const [fam] = variationFamiliesOfPart(base).filter(g => g.occurrence?.kind === 'you')
  expect(chooseVariation(base, fam, 'plain')).toBeNull()
  const hooked = chooseVariation(base, fam, 'hooked')
  expect(write(hooked)).toBe('#(-㇝x1㇇)\u0301')

  const side = parse('⿰口又', { open: true }).tree
  const [sideFam] = variationFamiliesOfPart(side).filter(g => g.occurrence?.kind === 'you')
  expect(sideFam.occurrence.path).toEqual([1])
  expect(sideFam.occurrence.form).toBe('plain')
  expect(write(chooseVariation(side, sideFam, 'hooked'))).toBe('⿰口#(-㇝x1㇇)')

  const bottom = parse('⿱爫#(-㇝x1㇇)', { open: true }).tree
  const [bottomFam] = variationFamiliesOfPart(bottom).filter(g => g.occurrence?.kind === 'you')
  expect(bottomFam.occurrence.path).toEqual([1])
  expect(bottomFam.occurrence.form).toBe('hooked')
  expect(write(chooseVariation(bottom, bottomFam, 'plain'))).toBe('⿱爫又')

  const enclosed = parse('⿸𠂇又', { open: true }).tree
  const [encFam] = variationFamiliesOfPart(enclosed).filter(g => g.occurrence?.kind === 'you')
  expect(encFam.occurrence.path).toEqual([1])
  expect(write(chooseVariation(enclosed, encFam, 'hooked'))).toBe('⿸𠂇#(-㇝x1㇇)')
})

test('compound hosts with multiple 又 occurrences expose each independently', () => {
  const tree = parse('⿰又#(-㇝x1㇇)', { open: true }).tree
  expect(youOccurrences(tree)).toEqual([
    { path: [0], form: 'plain' },
    { path: [1], form: 'hooked' },
  ])
  const groups = variationFamiliesOfPart(tree).filter(g => g.occurrence?.kind === 'you')
  expect(groups).toHaveLength(2)
  const first = chooseVariation(tree, groups[0], 'hooked')
  expect(write(first)).toBe('⿰#(-㇝x1㇇)#(-㇝x1㇇)')
  const secondGroups = variationFamiliesOfPart(first).filter(g => g.occurrence?.kind === 'you')
  expect(write(chooseVariation(first, secondGroups[1], 'plain'))).toBe('⿰#(-㇝x1㇇)又')
})

test('youOutline returns the hooked outline for hooked 又 aliases and null otherwise', () => {
  expect(youOutline('#(-㇝x1㇇)')?.d).toBeTruthy()
  expect(youOutline('#(㇝㇇^,0x1)')?.d).toBeTruthy()
  expect(youOutline('&X-01992;')?.d).toBeTruthy()
  expect(youOutline('又')).toBeNull()
  expect(youOutline(null)).toBeNull()
})

test('custom-components drawable preserves #(-㇝x1㇇) instead of downgrading to plain 又', () => {
  const data = JSON.parse(gunzipSync(readFileSync(new URL('../data/custom-components.json.gz', import.meta.url))).toString())
  const cc = createCustomComponents(data)
  expect(cc.drawable('#(-㇝x1㇇)')).toBe('#(-㇝x1㇇)')
  expect(cc.drawable('⿰口#(-㇝x1㇇)')).toBe('⿰口#(-㇝x1㇇)')
  expect(cc.drawable('#(㇝㇇^,0x1)')).toBe('#(-㇝x1㇇)')
  expect(cc.drawable('&X-01992;')).toBe('#(-㇝x1㇇)')
})
