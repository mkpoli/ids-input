import { expect, test } from 'bun:test'
import { crossedFamily, crossedSequences } from '../src/core/crossed.js'
import { chooseVariation, variationFamiliesOfPart } from '../src/core/variation-families.js'
import { encodedRcc } from '../demo/lib/rcc.js'
import { searchShape, substituteSequences } from '../src/core/search-shapes.js'

test('a crossed shape is chosen from its part\'s variants, written as chosen', () => {
  for (const shape of ['㐅', '乂', 'X', 'ㄨ', 'メ', '〤']) expect(variationFamiliesOfPart(shape).map(family => family.id)).toEqual([crossedFamily.id])
  expect(crossedFamily.forms.map(form => form.text)).toEqual(['㐅', '乂', 'X', 'ㄨ', 'メ', '〤'])
  expect(variationFamiliesOfPart('木').map(family => family.id)).not.toContain(crossedFamily.id)
  expect(chooseVariation('㐅', crossedFamily, 'X')).toBe('X')
  expect(chooseVariation('X', crossedFamily, '乂')).toBe('乂')
})

test('a whole description with a crossed shape is matched to the ones spelled with 㐅 or 乂, and searched as typed', () => {
  expect(crossedSequences('⿰X也')).toEqual(['⿰㐅也', '⿰乂也'])
  expect(crossedSequences('⿰メ也')).toEqual(['⿰㐅也', '⿰乂也'])
  expect(crossedSequences('⿰㐅也')).toEqual(['⿰乂也'])
  expect(crossedSequences('⿰木也')).toEqual([])
  expect(substituteSequences('⿰X也')).toEqual([])
  expect(searchShape('X', undefined)).toBe('X')
})

test('the records filed as an encoded character are asked by its code point', async () => {
  const asked = []
  const fetch = async url => { asked.push(String(url)); return new Response(JSON.stringify([{ id: 3235, ids: '⿰㐅也' }])) }
  expect(await encodedRcc('\u{323BF}', { fetch, cache: new Map() })).toEqual([{ id: 3235, ids: '⿰㐅也', layout: null, cover_key: null }])
  expect(asked).toEqual(['https://rare.glyphatlas.org/api/match?code=U%2B323BF'])
  expect(await encodedRcc('ab', { fetch, cache: new Map() })).toEqual([])
})

test('a crossed spelling keeps the notes and marks of the description typed', () => {
  expect(crossedSequences('⿻[1:]X也')).toEqual(['⿻[1:]㐅也', '⿻[1:]乂也'])
  expect(crossedSequences('⿰メ〮也')).toEqual(['⿰㐅〮也', '⿰乂〮也'])
})

test('each crossed form is captioned by its script', async () => {
  const { isoScript } = await import('../src/core/scripts.js')
  expect(['㐅', '乂', 'X', 'ㄨ', 'メ'].map(isoScript)).toEqual(['Hani', 'Hani', 'Latn', 'Bopo', 'Kana'])
  expect(isoScript('1')).toBeNull()
  expect(isoScript('㐅也')).toBeNull()
})
