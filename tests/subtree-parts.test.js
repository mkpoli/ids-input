import { expect, it } from 'bun:test'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { gzipSync, gunzipSync } from 'node:zlib'
import { subtrees, frequencies, strokeCounter, MANUAL_PARTS, MANUAL_SOURCES, manualUses, build } from '../scripts/build_subtree_parts.mjs'
import { parseIdsTable } from '../src/adapter/babelstone.js'
import { parse, write, replaceAt } from '../src/core/ids.js'

it('counts nested nodes, repeated leaves and regional alternatives separately', () => {
  const table = parseIdsTable('甲\t⿰木⿱木木(G) ⿰木⿱木木(T)\n乙\t⿱木木(G)')
  const entries = new Map(frequencies(table).map(entry => [entry.text, entry]))
  expect(entries.get('木')).toMatchObject({ uses: 2, occurrences: 5, nestedUses: 2 })
  expect(entries.get('⿱木木')).toMatchObject({ uses: 2, occurrences: 2, nestedUses: 1 })
  expect(entries.get('⿰木⿱木木').nestedUses).toBe(0)
})

it('preserves numbered unknowns, selectors and unary/ternary operators', () => {
  expect(subtrees('⿲{12}木󠄀⿾水').map(node => node.text)).toEqual(['{12}', '木󠄀', '水', '⿾水', '⿲{12}木󠄀⿾水'])
  const rejected = []
  expect(frequencies(parseIdsTable('甲\t⿲木木\n乙\t⿰木水'), rejected)).toHaveLength(3)
  expect(rejected).toEqual([{ char: '甲', text: '⿲木木' }])
})

it('derives stroke estimates while retaining unknown and cyclic counts', () => {
  const count = strokeCounter(parseIdsTable('甲\t⿰乙木\n乙\t⿱甲木'), [['木', 1, 4], ['水', 1, 4]])
  const strokes = text => count(subtrees(text).at(-1))
  expect(strokes('⿰木⿱木水')).toBe(12)
  expect(strokes('⿻木水')).toBe(8)
  expect(strokes('㇯木水')).toBeNull()
  expect(strokes('甲')).toBeNull()
  expect(strokes('⿰木{12}')).toBeNull()
})

it('ships all frequencies and selectable common compound parts with strokes', () => {
  const table = parseIdsTable(gunzipSync(readFileSync(new URL('../data/babelstone-ids.tsv.gz', import.meta.url))).toString())
  const report = JSON.parse(gunzipSync(readFileSync(new URL('../data/ids-subtrees.json.gz', import.meta.url))))
  const palette = JSON.parse(readFileSync(new URL('../data/ids-parts.json', import.meta.url)))
  expect(report.characters).toBe(103825)
  expect(report.parts.length).toBeGreaterThan(100000)
  const compounds = palette.parts.filter(row => !/^(?:\{\d+\}|&X-\d+;)$/.test(row[0]) && [...row[0]].length > 1)
  expect(compounds).toHaveLength(94)
  expect(compounds.find(row => row[0] === '⿰冫⿱丿丶')).toEqual(['⿰冫⿱丿丶', 113, 4, 1, null, 'c'])
  for (const [text, uses, strokes, derived, , kind] of compounds) {
    expect(parse(text).problem).toBeUndefined()
    if (MANUAL_PARTS.includes(text)) expect(uses).toBe(manualUses(table, text))
    else expect(uses).toBeGreaterThanOrEqual(30)
    expect(strokes).toBeGreaterThan(0)
    expect(derived).toBe(1)
    expect(kind).toBe('c')
    const tree = parse(text).tree
    expect(write(replaceAt(parse('⿰木水').tree, [1], tree))).toBe(`⿰木${text}`)
    if (!MANUAL_PARTS.includes(text)) expect(report.parts.find(row => row[0] === text)?.[1]).toBe(uses)
  }
})

it('keeps every manual shortcut a component no character of the corpus is written as', () => {
  const table = parseIdsTable(gunzipSync(readFileSync(new URL('../data/babelstone-ids.tsv.gz', import.meta.url))).toString())
  const spellings = new Set([...table.values()].flatMap(sequences => sequences.map(sequence => sequence.text)))
  expect(Object.values(MANUAL_SOURCES).flat()).toEqual(MANUAL_PARTS)
  expect(new Set(MANUAL_PARTS).size).toBe(MANUAL_PARTS.length)
  for (const text of MANUAL_PARTS) expect(subtrees(text).at(-1).op).toBeTruthy()
  // The corpus and han-compose entries describe no character of the corpus, so none of them doubles
  // for a component a character already encodes.
  expect([...MANUAL_SOURCES.corpus, ...MANUAL_SOURCES.hanCompose].filter(text => spellings.has(text))).toEqual([])
})

it('counts source placeholders and literal shortcuts once per character', () => {
  const table = parseIdsTable('甲\t⿱口{11}(G) ⿱口⿰冫⿱丿丶(T)\n乙\t⿰{11}{11}(G)\n丙\t⿱口{110}(G)')
  expect(manualUses(table, '⿰冫⿱丿丶')).toBe(2)
})

it('keeps raw counts when a literal manual shortcut crosses the frequency cutoff', () => {
  const root = mkdtempSync(`${tmpdir()}/ids-subtrees-`)
  try {
    mkdirSync(`${root}/data`)
    const lines = Array.from({ length: 50 }, (_, i) => `${String.fromCodePoint(0x4e00 + i)}\t⿱口⿰冫⿱丿丶(G)`)
    lines.push('乙\t⿱口{11}(G)')
    writeFileSync(`${root}/data/babelstone-ids.tsv.gz`, gzipSync(lines.join('\n')))
    writeFileSync(`${root}/data/ids-parts.json`, JSON.stringify({ parts: [['冫', 0, 2, 0, null, 'd'], ['丿', 0, 1, 0, null, 's'], ['丶', 0, 1, 0, null, 's']] }))
    build(pathToFileURL(root + '/'))
    const palette = JSON.parse(readFileSync(`${root}/data/ids-parts.json`))
    const report = JSON.parse(gunzipSync(readFileSync(`${root}/data/ids-subtrees.json.gz`)))
    expect(palette.parts.find(row => row[0] === '⿰冫⿱丿丶')[1]).toBe(51)
    expect(report.parts.find(row => row[0] === '⿰冫⿱丿丶')[1]).toBe(50)
  } finally { rmSync(root, { recursive: true, force: true }) }
})


it('keeps numbered palette rows and their source uses through the subtree builder', () => {
  const root = mkdtempSync(`${tmpdir()}/ids-subtrees-numbered-`)
  try {
    mkdirSync(`${root}/data`)
    writeFileSync(`${root}/data/babelstone-ids.tsv.gz`, gzipSync('甲\t⿱口{42}(G)'))
    const row = ['{42}', 42, 3, 0, '折', 'd', '彐', 'top of 录 (F2D4)', 0, null]
    writeFileSync(`${root}/data/ids-parts.json`, JSON.stringify({ parts: [row] }))
    build(pathToFileURL(root + '/'))
    const palette = JSON.parse(readFileSync(`${root}/data/ids-parts.json`))
    expect(palette.parts).toContainEqual(row)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('normalizes exact encoded shortcuts without losing source counts or IDS search aliases', () => {
  const palette = JSON.parse(readFileSync(new URL('../data/ids-parts.json', import.meta.url)))
  const report = JSON.parse(gunzipSync(readFileSync(new URL('../data/ids-subtrees.json.gz', import.meta.url))))
  for (const [ids, char] of Object.entries(palette.subtrees.encoded)) {
    expect(palette.parts.filter(row => row[0] === char)).toHaveLength(1)
    expect(palette.parts.some(row => row[0] === ids)).toBe(false)
    expect(report.parts.some(row => row[0] === ids)).toBe(true)
  }
  const table = parseIdsTable('甲\t⿰宂⿱宀儿(G)\n乙\t⿱口⿱宀儿(G)\n丙\t⿰宂木(G)')
  expect(manualUses(table, '宂', ['⿱宀儿'])).toBe(3)
})


it('counts all regional aliases of an encoded component without overwriting or doubling uses', () => {
  const root = mkdtempSync(`${tmpdir()}/ids-subtrees-aliases-`)
  try {
    mkdirSync(`${root}/data`)
    const lines = Array.from({ length: 35 }, (_, i) => `${String.fromCodePoint(0x5000 + i)}\t⿱口⿱艹罒(G) ⿱口⿱卝罒(T)`)
    lines.push('乙\t⿰木⿱艹罒(G)', '丙\t⿰木⿱卝罒(T)', '丁\t⿰木𦭝(G)')
    writeFileSync(`${root}/data/babelstone-ids.tsv.gz`, gzipSync(lines.join('\n')))
    writeFileSync(`${root}/data/ids-parts.json`, JSON.stringify({ parts: [['𦭝', 0, 9, 0, '豎', 'd'], ['艹', 0, 4, 0, '豎', 'd'], ['卝', 0, 4, 0, '豎', 'd'], ['罒', 0, 5, 0, '豎', 'd']] }))
    build(pathToFileURL(root + '/'))
    const first = readFileSync(`${root}/data/ids-parts.json`, 'utf8')
    expect(JSON.parse(first).parts.find(row => row[0] === '𦭝')[1]).toBe(38)
    build(pathToFileURL(root + '/'))
    expect(readFileSync(`${root}/data/ids-parts.json`, 'utf8')).toBe(first)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('keeps both yan enclosures as literal six-stroke shortcuts including encoded 产', async () => {
  const { paletteRows } = await import('../src/adapter/babelstone.js')
  const data = JSON.parse(readFileSync(new URL('../data/ids-parts.json', import.meta.url)))
  const rows = paletteRows(data)
  expect(rows.find(p => p.part === '⿳亠㐅厂')).toMatchObject({ strokes: 6, kind: 'c', uses: 0, aliases: ['⿱文厂'] })
  expect(rows.find(p => p.part === '⿳亠丷厂')).toMatchObject({ strokes: 6, kind: 'c', uses: 29, aliases: ['产'] })
  expect(rows.filter(p => p.part === '产')).toHaveLength(1)
  expect(data.subtrees.encoded['⿳亠丷厂']).toBeUndefined()
})

it('includes all requested components and translates zi.tools aliases into valid Unicode IDS', async () => {
  const { paletteRows } = await import('../src/adapter/babelstone.js')
  const data = JSON.parse(readFileSync(new URL('../data/ids-parts.json', import.meta.url)))
  const rows = paletteRows(data)
  for (const [part, strokes, uses] of [
    ['⿻𢆶戈',10,9], ['⿸尸彳',6,0], ['㇯鹿比',7,27], ['㇯馬灬',6,13], ['㇯鳥灬',7,25],
    ['⿰氵氵',6,0], ['⿱𰀪亻',4,0], ['⿲彳⿱山一攵',11,0],
    ['⿳亠口冖',7,28], ['⿸尸氺',8,1], ['⿳𰀉冖木',11,0], ['⿳卝罒冖',11,2], ['⿱丿乚',2,5],
  ]) {
    expect(rows.filter(row => row.part === part)).toHaveLength(1)
    expect(rows.find(row => row.part === part)).toMatchObject({ strokes, uses, kind: 'c' })
    expect(parse(part).problem).toBeUndefined()
  }
  for (const [part, alias] of [
    ['㇯鹿比','⿸广⿻[:-1]〢コ'], ['㇯馬灬','⿷#(-一丨b𠃌)𰀁'], ['㇯鳥灬','⿱丿⿷⿴#(一-𠃍丨b𠃌)一一'],
  ]) expect(rows.find(row => row.part === part).aliases).toContain(alias)
  expect(strokeCounter(new Map(), [])(subtrees('㇯木一').at(-1))).toBeNull()
})
