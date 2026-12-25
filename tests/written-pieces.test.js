import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createCustomComponents } from '../src/core/custom-components.js'
import { drawsWhole, writtenPieces } from '../src/core/written-pieces.js'

test('a description divides at its components no code point names', () => {
  expect(writtenPieces('⿱䒑&CDP-8CDE;')).toEqual([{ text: '⿱䒑', custom: false }, { text: '&CDP-8CDE;', custom: true }])
  expect(writtenPieces('⿰{43}匕').map(piece => piece.text)).toEqual(['⿰', '{43}', '匕'])
  expect(writtenPieces('&CDP-8CDE;H').map(piece => piece.text)).toEqual(['&CDP-8CDE;', 'H'])
  expect(writtenPieces('⿲{1}')).toEqual([{ text: '⿲{1}', custom: false }])
  expect(writtenPieces('{1}', '⿲{1}')).toEqual([{ text: '{1}', custom: false }])
  expect(writtenPieces('⿰&CDP-8CDE;⿲{1}')).toEqual([
    { text: '⿰', custom: false }, { text: '&CDP-8CDE;', custom: true }, { text: '⿲{1}', custom: false },
  ])
  expect(writtenPieces('⿱宀口')).toEqual([{ text: '⿱宀口', custom: false }])
})

test('only a component drawn whole and as itself is drawn', () => {
  const custom = createCustomComponents(JSON.parse(gunzipSync(readFileSync(new URL('../data/custom-components.json.gz', import.meta.url))).toString()))
  const whole = text => drawsWhole(custom.drawableLeaves(text))
  expect(whole('&CDP-8CDE;')).toBe(true)
  expect(whole('&U-i001+2FF1;')).toBe(false) // nothing draws it
  expect(whole('&CDP-884A;')).toBe(false) // a subtraction
  expect(whole('&CDP-8662;')).toBe(false) // an unknown part
  expect(drawsWhole({ text: '又', approximate: ['#(-㇝x1㇇)'] })).toBe(false)
})
