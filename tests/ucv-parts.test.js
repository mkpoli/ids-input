import { expect, it } from 'bun:test'
import data from '../data/ucv.json'
import { createUcvIndex } from '../src/core/ucv.js'
import { occurrenceChoices } from '../src/core/ucv-choice.js'
import { describedCharacters, partChoices, treePartChoices } from '../src/core/ucv-parts.js'
import { parse, write } from '../src/core/ids.js'

const index = createUcvIndex(/** @type {import('../src/core/ucv.js').UcvData} */ (data))
const tree = text => /** @type {import('../src/core/ids.js').Part} */ (parse(text, { open: true }).tree)
const written = (text, host = null) => treePartChoices(tree(text), host).map(choice => `${choice.entry} ${write(choice.tree)}`)
const offered = (char, splits) => occurrenceChoices(index, char, splits).flatMap(entry => entry.forms.map(form => form.write))

it('writes the part in which 黑 and 黒 differ wherever it stands above 灬', () => {
  expect(written('⿱&X-00067;灬')).toEqual(['184 ⿱里灬'])
  expect(written('⿱⿰里犬灬')).toEqual(['184 ⿱⿰&X-00067;犬灬'])
  expect(written('⿱⿰{68}占灬')).toEqual(['184 ⿱⿰里占灬'])
  expect(written('⿱⿰音里灬')).toEqual(['184 ⿱⿰音&X-00067;灬'])
  // 火 is 灬 written in full at the bottom.
  expect(written('⿱里火')).toEqual(['184 ⿱&X-00067;火'])
})

it('leaves a part alone outside its frame', () => {
  for (const text of ['⿰里予', '⿱旦里', '⿰火里', '⿱里⿰灬灬']) expect(written(text)).toEqual([])
  expect(partChoices(tree('⿱⿰里犬灬'), [0, 1])).toEqual([])
})

it('reaches the frame of 東 and 柬 only inside a character UCV 186 lists', () => {
  expect(written('⿰火⿻木日', '煉')).toEqual(['186 ⿰火⿻木⿴囗丷'])
  expect(written('⿰火⿻木⿴囗丷', '煉')).toEqual(['186 ⿰火⿻木日'])
  expect(written('⿰火⿻木日')).toEqual([])
  expect(written('⿰木⿻木日', '棟')).toEqual([])
})

it('keeps a level 2 entry to the characters it lists', () => {
  expect(offered('𠫥', ['⿱八⿱𠆢厶'])).not.toContain('⿱八⿱𠆢口')
  expect(occurrenceChoices(index, '𪭦', ['⿰扌⿱口勹']).map(group => group.id)).not.toContain('84')
})

it('gives a choice where the open place holds a whole form, never inside it', () => {
  // UCV 244 writes ⿷見丶 as 見 below 艹; the 見 inside ⿷見丶 is no such place.
  expect(partChoices(tree('⿱宀⿱艹⿷見丶'), [1, 1, 0])).toEqual([])
  expect(partChoices(tree('⿻甲⿱龷一'), [1, 0])).toEqual([])
})

it('offers the part inside a host that takes 黑 apart', () => {
  expect(offered('儻', ['⿰亻黨', '⿰亻⿱𫩠黑'])).toContain('⿰亻⿱𫩠黒')
  expect(offered('黙', ['⿱⿰里犬灬'])).toContain('⿱⿰&X-00067;犬灬')
  expect(offered('𭴬', ['⿱里火'])).toContain('⿱&X-00067;火')
})

it('offers a frame choice a later description brings to a place an earlier one read', () => {
  // 里 stands at the same place in both, and only the second holds it in ⿱⬚灬 of UCV 184.
  const ids = splits => occurrenceChoices(index, '黙', splits).map(group => group.id)
  expect(ids(['⿱⿰里犬大', '⿱⿰里犬灬'])).toContain('184')
  expect(ids(['⿱⿰里犬灬'])).toContain('184')
})

it('reads a tree opened down to its strokes as the character it describes', async () => {
  const table = new Map([['⿰火柬', ['煉']], ['⿰火東', ['煉']], ['⿻木⿴囗丷', ['柬']], ['⿻木日', ['東']]])
  const encoded = async (/** @type {string} */ text) => table.get(text) ?? []
  expect(await describedCharacters(tree('⿰火⿻木⿴囗丷'), encoded)).toEqual(['煉'])
  expect(await describedCharacters(tree('⿰火⿻木日'), encoded)).toEqual(['煉'])
  expect(await describedCharacters(tree('⿰木⿻木日'), encoded)).toEqual([])
  expect(await describedCharacters(null, encoded)).toEqual([])
  // Its 東 then holds UCV 186 again, which 煉 lists.
  const host = (await describedCharacters(tree('⿰火⿻木日'), encoded))[0]
  expect(partChoices(tree('⿰火⿻木日'), [1, 1], host).map(choice => choice.entry)).toContain('186')
})
