import { expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { isComponentForm } from '@han-compose/composer/component-forms'
import { hasPaletteGlyph, paletteSource } from '@han-compose/composer/palette'
import { compose } from '@han-compose/composer'
import { onlyBundled } from '@han-compose/composer/local'
import { hasUnicodeGlyph } from '@han-compose/composer/unicode'
import { paletteRows } from '../src/adapter/babelstone.js'
import { createCustomComponents } from '../src/core/custom-components.js'
import { customKind } from '../src/core/custom.js'
import { GONGCHE_PARTS } from '../src/core/gongche.js'
import { isNode, parse, write } from '../src/core/ids.js'

const read = name => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url)))
const gz = url => JSON.parse(gunzipSync(readFileSync(url)))
const engine = name => new URL(`../node_modules/@han-compose/composer/data/sources/${name}/outlines.json.gz`, import.meta.url)
it('draws every palette fallback as an editable component', async () => {
  // The palette's own lists and outlines ship with the engine's package; the numbered forms stay here.
  const engineData = 'node_modules/@han-compose/composer/data'
  const chars = JSON.parse(readFileSync(new URL(`../${engineData}/palette/fallback-characters.json`, import.meta.url)))
  const numbered = new Set(Object.keys(JSON.parse(readFileSync(new URL('../data/numbered-forms.json', import.meta.url))).forms.sans))
  const outlines = JSON.parse(gunzipSync(readFileSync(new URL(`../${engineData}/sources/palette/outlines.json.gz`, import.meta.url))))
  expect(Object.keys(outlines.records).sort()).toEqual([...chars].sort())
  const source = paletteSource({ load: async () => outlines })
  for (const char of chars) {
    if (numbered.has(char)) continue
    expect(hasPaletteGlyph(char)).toBe(true)
    expect(onlyBundled(`⿰${char}⬚`)).toBe(true)
    const drawn = await compose(source, `⿰${char}⬚`, { separate: true })
    expect(drawn.parts).toHaveLength(1)
    expect(drawn.parts[0].d.length).toBeGreaterThan(10)
  }
})

it('accounts for the leaves of every shipped palette entry', () => {
  const rows = [...GONGCHE_PARTS, ...paletteRows(read('ids-parts.json')), ...gz(new URL('../data/small-seal.json.gz', import.meta.url)).parts]
  const custom = createCustomComponents(gz(new URL('../data/custom-components.json.gz', import.meta.url)))
  const remote = read('palette-remote-glyphs.json')
  const remoteKeys = new Set(remote.keys)
  const local = ['tangut', 'small-seal', 'bopomofo'].map(name => gz(engine(name)).records)
  const missing = new Set()
  const visit = node => {
    if (node === null || isComponentForm(write(node))) return
    if (isNode(node)) return node.parts.forEach(visit)
    if (!hasPaletteGlyph(node) && !hasUnicodeGlyph(node) && !remoteKeys.has(node) && !local.some(records => records[node])) missing.add(node)
  }
  for (const { part, fragment, glyph } of rows) {
    if (glyph) {
      expect(hasPaletteGlyph(glyph)).toBe(true)
      continue
    }
    // A part this project names draws as the stroke chain its table gives it, which needs no outline.
    if (customKind(part) === 'entity') {
      expect(customKind(custom.drawable(part))).toBe('chain')
      continue
    }
    const text = /^\{\d+\}$/.test(part) ? fragment : part
    if (!text) continue
    const result = parse(text, { open: true })
    expect(result.problem).toBeUndefined()
    visit(result.tree)
  }
  expect([...missing]).toEqual([])
})
