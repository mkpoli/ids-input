import { expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createUcvIndex } from '../src/core/ucv.js'
import { ucvChoices } from '../src/core/ucv-choice.js'
import { coveredEntries, variationFamiliesOfPart } from '../src/core/variation-families.js'

const index = createUcvIndex(JSON.parse(readFileSync(new URL('../data/ucv.json', import.meta.url), 'utf8')))
const left = part => {
  const covered = coveredEntries(variationFamiliesOfPart(part))
  return ucvChoices(index, part).map(entry => entry.id).filter(id => !covered.has(id))
}

it('leaves no UCV entry beside the family that offers its shapes', () => {
  for (const part of ['夂', '夊', '文', '攵', '巳', '幺', '糸', '糹', '者', '艹', '告', '吿']) expect([part, left(part)]).toEqual([part, []])
})

it('keeps an entry no family offers', () => {
  expect(left('礻')).toEqual(['362'])
  expect(coveredEntries([])).toEqual(new Set())
})

it('leaves out a supplied family whose forms are all in the family of the part', () => {
  const pair = { id: 'pair', subjects: ['攴'], forms: [{ id: 'a', text: '攵' }, { id: 'b', text: '攴' }] }
  const other = { id: 'other', subjects: ['攵'], forms: [{ id: 'a', text: '攵' }, { id: 'c', text: '𣥂' }] }
  const ids = variationFamiliesOfPart('攵', () => [pair, other]).filter(family => !family.occurrence).map(family => family.id)
  expect(ids).toEqual(['other'])
})

it('tags a form with every entry of its family that lists it', () => {
  for (const part of ['攵', '巳', '告']) {
    const [family] = variationFamiliesOfPart(part).filter(family => family.occurrence)
    const covered = coveredEntries([family])
    // UCV 70 lists 告 and 吿, whose shapes the family writes by name.
    const names = { '&VR-544A-01;': '告', '&VR-544A-02;': '吿' }
    for (const form of family.forms) {
      const listing = index.entries.filter(entry => covered.has(entry.id) && entry.forms.some(one => one.text === (names[form.text] ?? form.text))).map(entry => entry.id)
      expect([form.text, form.ucv ?? '']).toEqual([form.text, listing.join(', ')])
    }
  }
})
