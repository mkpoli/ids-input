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
