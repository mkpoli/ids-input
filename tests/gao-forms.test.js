import { expect, it } from 'bun:test'
import { parse, write } from '../src/core/ids.js'
import { chooseVariation, coveredEntries, gaoOccurrences, gaoOutline, variationFamiliesOfPart } from '../src/core/variation-families.js'

const PLAIN = '&VR-544A-01;', GAP = '&VR-544A-02;', JOINED = '&VR-544A-03;'
const familiesOf = part => variationFamiliesOfPart(part).filter(family => family.occurrence?.kind === 'gao')

it('finds 告, 吿 and each named stem, inside encoded characters too', () => {
  expect(gaoOccurrences('告')).toEqual([{ path: [], form: null }])
  expect(gaoOccurrences('吿')).toEqual([{ path: [], form: 'encoded' }])
  expect([PLAIN, GAP, JOINED].map(text => gaoOccurrences(text)[0].form)).toEqual(['plain', 'gap', 'joined'])
  expect(gaoOccurrences(parse('⿰木告').tree)).toEqual([{ path: [1], form: null }])
  expect(gaoOccurrences('浩')).toEqual([{ path: [1], form: null }])
  expect(gaoOccurrences('簉')).toEqual([{ path: [1, 1], form: null }])
  expect(gaoOccurrences('舌')).toEqual([])
  expect(gaoOccurrences(null)).toEqual([])
})

it('offers each shape once, tagging those UCV 70 lists', () => {
  const [family] = familiesOf('告')
  expect(family.forms.map(form => form.id)).toEqual(['plain', 'gap', 'joined', 'u9fb4'])
  expect(family.forms.filter(form => form.ucv === '70').map(form => form.id)).toEqual(['plain', 'gap', 'u9fb4'])
  expect([...coveredEntries([family])]).toEqual(['70'])
  expect(new Set(family.forms.map(form => form.outline?.d)).size).toBe(4)
  expect([PLAIN, GAP, JOINED].map(text => gaoOutline(text)?.d)).toEqual(family.forms.slice(0, 3).map(form => form.outline.d))
  expect(gaoOutline('告')).toBeNull()
  expect(gaoOutline(undefined)).toBeNull()
})

it('switches between stems and back to 告, keeping marks', () => {
  let part = parse('⿰木告').tree
  for (const [id, written] of [['gap', `⿰木${GAP}`], ['joined', `⿰木${JOINED}`], ['plain', `⿰木${PLAIN}`], ['u9fb4', '⿰木⿱𠂒龴'], [null, '⿰木告']]) {
    part = chooseVariation(part, familiesOf(part)[0], id)
    expect(write(part)).toBe(written)
  }
  expect(chooseVariation(part, familiesOf(part)[0], null)).toBeNull()
  expect(write(chooseVariation('告\u0301', familiesOf('告\u0301')[0], 'gap'))).toBe(`${GAP}\u0301`)
  expect(write(chooseVariation('吿', familiesOf('吿')[0], null))).toBe('告')
})

it('opens an encoded character down to its 告', () => {
  for (const [char, written] of [['浩', `⿰氵${JOINED}`], ['造', `⿺辶${JOINED}`], ['梏', `⿰木${JOINED}`], ['簉', `⿱𥫗⿺辶${JOINED}`]]) {
    expect(write(chooseVariation(char, familiesOf(char)[0], 'joined'))).toBe(written)
  }
})

it('opens a compatibility ideograph and its variation sequence', () => {
  for (const char of ['\u{2F903}', '浩\uFE00']) {
    expect(gaoOccurrences(char)).toEqual([{ path: [1], form: null }])
    expect(write(chooseVariation(char, familiesOf(char)[0], 'gap'))).toBe(`⿰氵${GAP}`)
  }
})

it('addresses each 告 of a description apart', () => {
  const part = parse('⿰告告').tree
  const families = familiesOf(part)
  expect(families.map(family => family.occurrence.path)).toEqual([[0], [1]])
  expect(write(chooseVariation(part, families[1], 'gap'))).toBe(`⿰告${GAP}`)
})
