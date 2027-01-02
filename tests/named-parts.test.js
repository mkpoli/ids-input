import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { babelStoneAdapter, paletteRows } from '../src/adapter/index.js'
import { createCustomComponents } from '../src/core/custom-components.js'
import { createNameSearch, parse, readNames } from '../src/core/index.js'
import { namedParts, withNames, withPalette } from '../scripts/build_named_parts.mjs'

const read = name => readFileSync(new URL(`../${name}`, import.meta.url))
const editorial = JSON.parse(read('scripts/data/custom-editorial.json')).rows
const parts = namedParts(editorial, read('data/custom-ids.tsv').toString())
const names = read('data/component-names.tsv').toString()
const document = JSON.parse(read('data/ids-parts.json'))
const custom = JSON.parse(gunzipSync(read('data/custom-components.json.gz')))
const WAVE = '&X-02060;', CHAIN = '#(-◟-◞◜◝-◟-◞)'

describe('a part this project names', () => {
  it('has the names and the palette row its editorial row gives it', () => {
    expect(withNames(names, parts)).toBe(names)
    expect(withPalette(document, parts)).toEqual(document)
    expect(paletteRows(document).find(row => row.part === WAVE)).toMatchObject({ strokes: 1, kind: 'd', names: expect.arrayContaining(['wave', '波浪']) })
  })
  it('loses them when the row goes', () => {
    expect(withNames(names, [])).not.toContain('\tids-input\t')
    expect(withPalette(document, []).parts.some(row => row[0] === WAVE)).toBe(false)
  })
  it('stands in a description and draws as its stroke chain', () => {
    const table = createCustomComponents(custom)
    expect(parse(`⿱⿰力乚${WAVE}`).problem).toBeFalsy()
    expect(table.drawable(`⿱⿰力乚${WAVE}`)).toBe(`⿱⿰力乚${CHAIN}`)
    expect(table.form(CHAIN)).toMatchObject({ id: 'X-02060', editorial: true, strokes: 1 })
    expect(table.describe(WAVE).names.map(name => name.text)).toEqual([CHAIN])
  })
  it('is found by each of its names', () => {
    const search = createNameSearch(readNames(names))
    for (const name of ['wave', 'Wavy line', '波浪', '波線', '波线', '波浪線', '波浪线', '물결', '물결선']) expect(search.search(name)[0]?.char).toBe(WAVE)
  })
  it('comes first in the component search, with its stroke count', async () => {
    const adapter = babelStoneAdapter({ sequences: new Map(), namesText: names, palette: paletteRows(document), custom })
    expect((await adapter.search('wave'))[0]).toMatchObject({ char: WAVE, label: 'wave', strokes: 1 })
    expect((await adapter.search('물결'))[0]).toMatchObject({ char: WAVE, strokes: 1 })
  })
  it('is found by its identifier, alone', async () => {
    const options = { sequences: new Map(), namesText: names, palette: paletteRows(document) }
    for (const query of [WAVE, 'X-02060', 'x-02060']) {
      expect(await babelStoneAdapter({ ...options, custom }).search(query)).toEqual([{ char: WAVE, label: 'wavy line, written in one stroke', strokes: 1 }])
      expect(await babelStoneAdapter(options).search(query)).toEqual([{ char: WAVE, label: 'X-02060', strokes: 1 }])
    }
    expect((await babelStoneAdapter({ ...options, custom }).search('X-99999')).some(hit => hit.char.startsWith('&'))).toBe(false)
  })
  it('is read from this repository by the workshop, its catalogue and its share cards', () => {
    for (const file of ['demo/lib/workshop-adapter.js', 'demo/Unencoded.svelte', 'scripts/og-assets.mjs']) {
      const text = read(file).toString()
      expect(text).toContain('../data/custom-components.json.gz')
      expect(text).not.toMatch(/(?:composer\/data\/|ENGINE, ')custom-components/)
    }
  })
})
