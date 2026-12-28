// A glyph that places an older revision of another glyph is described by the form that revision has.
import { expect, it } from 'bun:test'
import { createFollower, referencesOf } from '../scripts/lib/glyph-revisions.mjs'
import { createDescriber } from '../scripts/lib/variant-descriptions.mjs'

const OLD = '1:0:0:20:60:180:60$1:0:0:100:60:100:180'
const NEW = '1:0:0:20:60:180:60$1:0:0:100:20:100:180$1:0:0:20:180:180:180'
const place = (/** @type {string} */ name) => `99:0:0:0:0:200:200:${name}`
/** @param {Record<string, string>} rows */
const dump = rows => new Map(Object.entries(rows).map(([name, data]) => [name, { related: '', data }]))

it('reads the references a row places with their revisions', () => {
  expect(referencesOf('99:0:0:0:0:200:80:u8279-03@5$1:0:0:14:103:186:69$99:0:0:0:80:200:200:u5ddf-j@3:0:0:0')).toEqual(['u8279-03@5', 'u5ddf-j@3'])
})

it('follows an older revision to the glyph it was another name of', () => {
  const glyphs = dump({ a: NEW, b: OLD })
  expect(createFollower(glyphs, new Map([['a@3', place('b')]]))('a@3')).toBe('b')
  // Through a glyph that was itself another name then.
  expect(createFollower(dump({ a: NEW, b: OLD, c: NEW }), new Map([['a@3', place('c@2')], ['c@2', place('b')]]))('a@3')).toBe('b')
})

it('keeps the present glyph where its form is the revision\'s or no other glyph has that form by name', () => {
  const glyphs = dump({ a: NEW, b: OLD, moved: NEW.replaceAll('180', '182') })
  const follow = createFollower(glyphs, new Map([['moved@1', NEW], ['a@1', OLD], ['a@2', place('b').replace('200:200', '200:180')], ['loop@1', place('loop@1')]]))
  for (const [reference, glyph] of [['a', 'a'], ['a@9', 'a'], ['moved@1', 'moved'], ['a@1', 'a'], ['a@2', 'a'], ['loop@1', 'loop']]) expect(follow(reference)).toBe(glyph)
})

it('describes 荒 by the form of 巟 its glyph places', () => {
  // 荒 U+E0103 places an older revision of 巟's Japanese form, which then was the glyph of 巟 U+E0100.
  const top = '1:0:0:20:40:180:40$1:0:0:70:10:70:70$1:0:0:130:10:130:70'
  const glyphs = dump({
    'u8352-ue0103': '99:0:0:0:0:200:80:u8279$99:0:0:0:80:200:200:u5ddf-j@3', 'u8352-ue0104': '99:0:0:0:0:200:80:u8279$99:0:0:0:80:200:200:u5ddf-j',
    'u8279': top, 'u5ddf': NEW, 'u5ddf-j': place('u5ddf'), 'u5ddf-ue0100': OLD,
  })
  const describe = createDescriber(glyphs, char => char === '荒' ? ['⿱艹巟'] : [], null, new Map(), createFollower(glyphs, new Map([['u5ddf-j@3', place('u5ddf-ue0100')]])))
  expect(describe('荒\u{E0103}')?.description).toBe('⿱艹巟\u{E0100}')
  expect(describe('荒\u{E0104}')?.description).toBe('⿱艹巟')
})
