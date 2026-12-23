// The project's curated descriptions lead the table; the source's spelling stays as an alternative.
import { expect, it } from 'bun:test'
import { babelStoneAdapter } from '../src/adapter/babelstone.js'

it('puts a curated description before the source it corrects', async () => {
  const source = new Map([['𣲍', [{ text: '⿰水兀', sources: ['babelstone'] }]]])
  const adapter = babelStoneAdapter({
    table: source,
    project: 'https://example.test/ids-project.tsv',
    fetch: async () => new Response('𣲍\t⿰氵兀\n'),
  })
  const table = await adapter.table()
  expect(table.get('𣲍')?.map(row => row.text)).toEqual(['⿰氵兀', '⿰水兀'])
})

it('suppresses superseded upstream descriptions so ⿰立𤣥 stays unencoded while ⿰立玄 resolves to 𥩚', async () => {
  const source = new Map([
    ['𥩚', [{ text: '⿰立𤣥', regions: 'G', sources: ['babelstone'] }, { text: '⿰立玄', sources: ['zitools'] }]],
  ])
  const adapter = babelStoneAdapter({ table: source, worker: null })
  expect(await adapter.encoded('⿰立玄')).toEqual(['𥩚'])
  expect(await adapter.encoded('⿰立𤣥')).toEqual([])
})
