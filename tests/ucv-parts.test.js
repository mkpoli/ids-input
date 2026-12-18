import { expect, it } from 'bun:test'
import data from '../data/ucv.json'
import { createUcvIndex } from '../src/core/ucv.js'
import { occurrenceChoices } from '../src/core/ucv-choice.js'
import { partChoices, treePartChoices } from '../src/core/ucv-parts.js'
import { parse, write } from '../src/core/ids.js'

const index = createUcvIndex(/** @type {import('../src/core/ucv.js').UcvData} */ (data))
const tree = text => /** @type {import('../src/core/ids.js').Part} */ (parse(text, { open: true }).tree)
const written = text => treePartChoices(tree(text)).map(choice => `${choice.entry} ${write(choice.tree)}`)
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

it('reaches the frame of 東 and 柬 inside a host', () => {
  expect(written('⿰火⿻木日')).toEqual(['186 ⿰火⿻木⿴囗丷'])
  expect(written('⿰火⿻木⿴囗丷')).toEqual(['186 ⿰火⿻木日'])
})

it('offers the part inside a host that takes 黑 apart', () => {
  expect(offered('儻', ['⿰亻黨', '⿰亻⿱𫩠黑'])).toContain('⿰亻⿱𫩠黒')
  expect(offered('黙', ['⿱⿰里犬灬'])).toContain('⿱⿰&X-00067;犬灬')
  expect(offered('𭴬', ['⿱里火'])).toContain('⿱&X-00067;火')
})

it('offers a frame choice a later description brings to a place an earlier one read', () => {
  // ⿱⬚儿 of UCV 354b frames 口 only in the second description of 兎.
  const ids = splits => occurrenceChoices(index, '兎', splits).map(group => group.id)
  expect(ids(['⿷⿸⿻⿱㇒口丿乚丶', '⿷⿱⿻⿱㇒口丨儿丶'])).toContain('354b')
  expect(ids(['⿷⿱⿻⿱㇒口丨儿丶'])).toContain('354b')
})
