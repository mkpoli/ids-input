import { describe, expect, it } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { customsOf, parse, write } from '../src/core/ids.js'
import { createCustomComponents } from '../src/core/custom-components.js'
import { askDrawable } from '../src/core/preview.js'
import { babelStoneAdapter } from '../src/adapter/babelstone.js'
import { atoms, besides, createFrame, plainTree, solve, subtract, without } from '../scripts/lib/custom-equivalences.mjs'

/** @param {Record<string, string[]>} rows */
const table = rows => new Map(Object.entries(rows).map(([char, texts]) => [char, texts.map(plainTree)]))
const tree = text => plainTree(text)

describe('a custom component in another table\'s parts', () => {
  const zi = table({ 鸟: ['⿴乌丶'], 乌: ['⿱丿⿹#(-𠃌㇉)一'], 岛: ['⿹⿱丿⿴#(-𠃌㇉)丶山'] })
  const babel = table({ 鸟: ['⿹{53}一'], 岛: ['⿹{53}山'] })

  it('reads a table down to its smallest parts and back to the characters they make', () => {
    const frame = createFrame(zi)
    expect(write(frame.expand('鸟'))).toBe('⿴⿱丿⿹#(-𠃌㇉)一丶')
    expect(write(frame.collapse(tree('⿰木⿱丿⿹#(-𠃌㇉)一')))).toBe('⿰木乌')
  })

  it('takes parts out of a tree, and refuses where the part to take is not the only one', () => {
    expect(write(without(tree('⿴⿱丿⿹#(-𠃌㇉)一丶'), ['一']))).toBe('⿴⿱丿#(-𠃌㇉)丶')
    expect(write(without(tree('⿲木火土'), ['火']))).toBe('⿰木土')
    expect(without(tree('⿰木木'), ['木'])).toBeNull()
    expect(without(tree('⿰木火'), ['水'])).toBeNull()
    expect(atoms(tree('⿰⿾止木'))).toEqual(['⿾止', '木'])
    expect(besides(tree('⿱丿⿹{53}一'), '{53}').map(write)).toEqual(['丿', '一'])
  })

  it('solves the component from the characters both tables describe', () => {
    const found = solve(babel, createFrame(zi))
    expect([...found.get('{53}')]).toEqual([['⿴⿱丿#(-𠃌㇉)丶', ['鸟']], ['⿱丿⿴#(-𠃌㇉)丶', ['岛']]])
  })

  it('writes a subtraction on the part that holds what is taken out', () => {
    const holds = part => part === '{53}' ? ['丿', '#(-𠃌㇉)', '丶'] : [part]
    expect(write(subtract(tree('⿹{53}一'), ['丶'], holds, mine => mine[0]))).toBe('⿹㇯{53}丶一')
    expect(write(subtract(tree('⿹{53}一'), ['一'], holds, mine => mine[0]))).toBe('{53}')
    expect(subtract(tree('⿹{53}一'), ['木'], holds, mine => mine[0])).toBeNull()
  })
})

describe('data/custom-components.json.gz', () => {
  const doc = JSON.parse(gunzipSync(readFileSync(new URL('../data/custom-components.json.gz', import.meta.url))).toString('utf8'))
  const component = text => doc.components.find(row => row.text === text)

  it('lists every custom component of the three tables with its source', () => {
    expect(doc.format).toBe('ids-input/custom-components')
    expect(doc.licence).toBe('GPL-2.0-or-later')
    expect(doc.counts.components).toBe(doc.components.length)
    expect(new Set(doc.components.map(row => row.text)).size).toBe(doc.components.length)
    expect(component('{53}')).toMatchObject({ kind: 'numbered', source: 'babelstone', description: 'outside of 鸟岛 (F2E7)' })
    expect(component('&CDP-8BD0;')).toMatchObject({ kind: 'entity', source: 'chise' })
    expect(component('#(-𠃌㇉)')).toMatchObject({ kind: 'chain', source: 'zi-tools' })
    for (const row of doc.components) for (const item of row.equivalents) {
      expect(['babelstone', 'chise', 'zi-tools']).toContain(item.in)
      expect(item.in).not.toBe(row.source)
      if (item.status === 'verified') expect(item.count).toBeGreaterThanOrEqual(2)
      expect(parse(item.text, { open: true }).problem).toBeUndefined()
    }
  })

  it('says what the outside of 鸟 is in each notation', () => {
    const outside = component('{53}').equivalents
    expect(outside.find(item => item.in === 'chise')).toMatchObject({ text: '&CDP-8964;', status: 'verified' })
    expect(outside.find(item => item.in === 'zi-tools')).toMatchObject({ text: '⿱丿⿴#(-𠃌㇉)丶', status: 'verified', basis: 'difference' })
    expect(component('#(-𠃌㇉)').equivalents.find(item => item.in === 'babelstone')).toMatchObject({ text: '㇯㇯{53}丿丶', basis: 'inverse' })
    expect(component('{53}').subtractions).toContain('㇯鸟一')
  })

  it('carries the descriptions of characters that follow', () => {
    const of = char => doc.characters.filter(row => row.char === char)
    expect(of('乌').find(row => row.in === 'babelstone')).toMatchObject({ text: '⿹㇯{53}丶一', basis: 'subtraction', of: '㇯鸟丶', from: 'zi-tools' })
    expect(of('鸟').find(row => row.in === 'zi-tools')).toMatchObject({ text: '⿹⿱丿⿴#(-𠃌㇉)丶一', basis: 'substitution', of: '⿹{53}一' })
    for (const row of doc.characters) expect(parse(row.text).problem).toBeUndefined()
    // A character is never said in terms of itself, nor a doubled part taken out once.
    for (const row of doc.characters) expect(row.text.includes(row.char)).toBe(false)
    expect(of('千').some(row => row.basis === 'subtraction' && row.of.startsWith('㇯𠦅'))).toBe(false)
  })

  it('records the stroke letters with their sources', () => {
    expect(doc.strokeLetters.find(row => row.stroke === '㇉')).toEqual({ stroke: '㇉', chain: 'SHSg', sources: ['bai-ids', 'midzchi'] })
    expect(doc.strokeLetters.find(row => row.stroke === '㇛')).toEqual({ stroke: '㇛', chain: 'PD', sources: ['midzchi'] })
    expect(doc.sources.map(source => source.id)).toEqual(['babelstone', 'chise', 'zi-tools', 'bai-ids', 'midzchi'])
  })

  // The zi.tools table is fetched once and cached; without it the build cannot be repeated offline.
  it.skipIf(!existsSync(new URL('../cache/custom-components', import.meta.url)))('is reproduced by its build', () => {
    const run = spawnSync('bun', ['scripts/build_custom_components.mjs', '--check'], { cwd: new URL('..', import.meta.url).pathname })
    expect(run.status).toBe(0)
  }, 120000)
})

describe('what draws a custom component', () => {
  const doc = JSON.parse(gunzipSync(readFileSync(new URL('../data/custom-components.json.gz', import.meta.url))).toString('utf8'))
  const custom = createCustomComponents(doc)

  it('writes a description with characters, private-use glyphs or descriptions in their place', () => {
    expect(custom.get('{22}').draw).toBe('⿺㇉一')
    expect(custom.drawable('⿹{22}一')).toBe('⿹⿺㇉一一')
    // An entity draws as the number it is confirmed to be, and that as its glyph.
    expect(custom.get('&CDP-8BD0;').draw).toBe(custom.get('{7}').draw)
    expect(custom.drawable('⿱&CDP-8BD0;心').codePointAt(1)).toBe(0xf4f3)
    // A number BabelStone gives no fragment draws as the glyph its font has for it.
    expect([...custom.drawable('⿹{53}一')]).toHaveLength(3)
    expect(custom.drawable('⿹{53}一').codePointAt(1)).toBe(0xf2e7)
    expect(customsOf(parse(custom.drawable('⿱丿⿹#(-𠃌㇉)一')).tree)).toEqual([])
  })

  it('leaves the rest as it is', () => {
    expect(custom.drawable('⿰木木')).toBe('⿰木木')
    expect(custom.drawable('⿰木{9999}')).toBe('⿰木{9999}')
    expect(custom.drawable('⿰{木')).toBe('⿰{木')
    expect(custom.drawable('⿻[1:]丨{22}')).toBe('⿻[1:]丨⿺㇉一')
    for (const row of doc.components) if (row.draw) expect(customsOf(parse(row.draw, { open: true }).tree)).toEqual([])
    expect(doc.counts.drawable).toBe(doc.components.filter(row => row.draw).length)
    // Two components that are each the other less a part do not draw as one another.
    for (const row of doc.components) if (row.draw) expect([...row.draw].length).toBeLessThanOrEqual(64)
    expect(custom.get('#(-㇇𠃊)').draw.startsWith('㇯')).toBe(true)
    expect(custom.get('&CDP-87FE;').draw.includes('㇯')).toBe(false)
  })

  it('reaches a preview through the adapter', async () => {
    const adapter = babelStoneAdapter({ table: new Map(), custom: doc })
    expect(await adapter.drawable('⿹{22}一')).toEqual({ text: '⿹⿺㇉一一', leaves: [0, 0, 1] })
    const asked = []
    const ask = askDrawable(async (text, { onSketch } = {}) => {
      asked.push(text)
      onSketch?.([{ index: 0, box: [0, 0, 100, 500], empty: false }, { index: 1, box: [0, 500, 600, 100], empty: false }, { index: 2, box: [300, 300, 200, 50], empty: false }])
      return { d: '', parts: [{ leaf: 0, origin: 'glyph ㇉', box: [], d: '' }, { leaf: 1, origin: 'glyph 一', box: [], d: '' }, { leaf: 2, origin: 'glyph 一', box: [], d: '' }] }
    }, adapter.drawable)
    // The parts and the sketch are numbered by the components of the description asked for.
    let sketch = null
    const drawn = await ask('⿹{22}一', { onSketch: leaves => { sketch = leaves } })
    expect(drawn.parts.map(part => part.leaf)).toEqual([0, 0, 1])
    expect(sketch).toEqual([{ index: 0, box: [0, 0, 600, 600], empty: false }, { index: 1, box: [300, 300, 200, 50], empty: false }])
    expect((await ask('⿰木木')).parts.map(part => part.leaf)).toEqual([0, 1, 2])
    expect(asked).toEqual(['⿹⿺㇉一一', '⿰木木'])
    expect(askDrawable(undefined, adapter.drawable)).toBeUndefined()
  })

  it('preserves composer-owned rate, 𦈁, and surgical 幺 host spellings and falls back only when missing', async () => {
    const adapter = babelStoneAdapter({ table: new Map(), custom: doc })
    // 率 hosts (both {11} and &X-00011;, with or without trailing loose mark), 𦈁, and silk hosts ({86}) stay intact.
    for (const seq of [
      '⿳亠⿴{11}&VR-5E7A-03;十',
      '⿳亠⿴&X-00011;&VR-5E7A-03;十',
      '⿳亠⿴{11}&VR-5E7A-03;十ˊ',
      '⿰⿳亠⿴{11}&VR-5E7A-03;十遺',
      '⿰𦃃⿳亠⿴{11}&VR-5E7A-03;十',
      '⿰⿱&VR-5E7A-03;{86}工',
      '⿰⿱&VR-5E7A-03;{86}糸',
      '⿱&VR-5E7A-03;{86}',
      '⿱&VR-5E7A-03;{86}ˊ',
    ]) {
      expect((await adapter.drawable(seq)).text).toBe(seq)
    }
    // &X-00086; in ids-input's ledger is {87} (not {86}), so it must not be misclassified as 糹.
    expect((await adapter.drawable('⿱&VR-5E7A-03;&X-00086;')).text).toBe(`⿱&VR-5E7A-03;${custom.get('{87}').draw}`)
    // Ordinary custom components outside the composer-owned subtree still expand with exact leaf mapping.
    const mixed = await adapter.drawable('⿰{51}⿳亠⿴{11}&VR-5E7A-03;十')
    expect(mixed.text).toBe(`⿰${custom.get('{51}').draw}⿳亠⿴{11}&VR-5E7A-03;十`)
    expect(mixed.leaves).toEqual([0, 1, 2, 3, 4])
    // Explicit fallback expands composer subtrees when a face cannot draw a preserved numbered component.
    expect((await adapter.drawable('⿱&VR-5E7A-03;{86}', { expandComposer: true })).text).toBe('⿱&VR-5E7A-03;⿲丶丶丶')
    const seen = []
    const ask = askDrawable(async text => {
      seen.push(text)
      if (text.includes('{86}')) return { d: '', missing: ['{86}'], faceFallback: 'serif', parts: [{ leaf: 0, d: '' }] }
      return { d: 'M0 0', missing: [], faceFallback: 'serif', parts: [{ leaf: 0, d: '' }, { leaf: 1, d: '' }, { leaf: 2, d: '' }, { leaf: 3, d: '' }] }
    }, adapter.drawable)
    const retried = await ask('⿱&VR-5E7A-03;{86}')
    expect(seen).toEqual(['⿱&VR-5E7A-03;{86}', '⿱&VR-5E7A-03;⿲丶丶丶'])
    expect(retried.missing).toEqual([])
    expect(retried.parts.map(part => part.leaf)).toEqual([0, 1, 1, 1])
    // Retries on faceFallback and buffers onSketch so a discarded retry never corrupts caller sketch state.
    const sketches = []
    const askDiscarded = askDrawable(async (text, { onSketch } = {}) => {
      onSketch?.([{ index: 0, box: text.includes('{86}') ? [0, 0, 100, 100] : [50, 50, 200, 200], empty: false }])
      return { d: text, faceFallback: 'sans', parts: [{ leaf: 0, d: '' }] }
    }, adapter.drawable)
    const kept = await askDiscarded('⿰⿱&VR-5E7A-03;{86}工', { onSketch: s => sketches.push(s) })
    expect(kept.d).toBe('⿰⿱&VR-5E7A-03;{86}工')
    expect(sketches).toHaveLength(1)
    expect(sketches[0][0].box).toEqual([0, 0, 100, 100])
    // Retries when a non-default face succeeds after expanding {86}.
    const seenFallback = []
    const askFallback = askDrawable(async text => {
      seenFallback.push(text)
      if (text.includes('{86}')) return { d: 'M0 0', faceFallback: 'sans', parts: [{ leaf: 0, d: '' }] }
      return { d: 'M1 1', missing: [], parts: [{ leaf: 0, d: '' }, { leaf: 1, d: '' }, { leaf: 2, d: '' }, { leaf: 3, d: '' }, { leaf: 4, d: '' }] }
    }, adapter.drawable)
    const stayedInFace = await askFallback('⿰⿱&VR-5E7A-03;{86}工')
    expect(seenFallback).toEqual(['⿰⿱&VR-5E7A-03;{86}工', '⿰⿱&VR-5E7A-03;⿲丶丶丶工'])
    expect(stayedInFace.faceFallback).toBeUndefined()
    expect(stayedInFace.parts.map(part => part.leaf)).toEqual([0, 1, 1, 1, 2])
    // An unrelated missing numbered component ({999}) must not trigger fallback expansion of a healthy 率 subtree.
    const unrelatedSeen = []
    const askUnrelated = askDrawable(async text => {
      unrelatedSeen.push(text)
      return { d: text, missing: ['{999}'], parts: [{ leaf: 0, d: '' }] }
    }, adapter.drawable)
    const unrelated = await askUnrelated('⿰{999}⿳亠⿴{11}&VR-5E7A-03;十')
    expect(unrelatedSeen).toEqual(['⿰{999}⿳亠⿴{11}&VR-5E7A-03;十'])
    expect(unrelated.d).toBe('⿰{999}⿳亠⿴{11}&VR-5E7A-03;十')
    // Abort during retry propagates instead of resolving with a stale fallback drawing.
    const ac = new AbortController()
    const askAbort = askDrawable(async (text, { signal } = {}) => {
      if (text.includes('{86}')) {
        ac.abort()
        return { d: 'M0 0', missing: ['{86}'], parts: [] }
      }
      signal?.throwIfAborted()
      return { d: 'M1 1', missing: [], parts: [] }
    }, adapter.drawable)
    const aborted = await askAbort('⿱&VR-5E7A-03;{86}', { signal: ac.signal })
    expect(aborted.missing).toEqual(['{86}'])
  })

  it('uses only public @han-compose/composer subpath exports in custom-components.js', async () => {
    const { readFile } = await import('node:fs/promises')
    const source = await readFile(new URL('../src/core/custom-components.js', import.meta.url), 'utf8')
    expect(source).not.toMatch(/@han-compose\/composer\/src\//)
    const { rateRenderChoice } = await import('@han-compose/composer/rate-forms')
    const { yaoFamily } = await import('@han-compose/composer/yao-catalogue')
    const { yaoCharacters, yaoDecomposition } = await import('@han-compose/composer/yao-occurrences')
    expect(typeof rateRenderChoice).toBe('function')
    expect(Array.isArray(yaoFamily?.forms) && yaoFamily.forms.length > 0).toBe(true)
    expect(Array.isArray(yaoCharacters) && yaoCharacters.length > 0).toBe(true)
    expect(typeof yaoDecomposition).toBe('function')
  })
})
