// Give the parts this project names itself (the rows of scripts/data/custom-editorial.json with
// `searchNames`) their places in the component search and the parts palette: a row per name in
// data/component-names.tsv, and a row with the stroke count in data/ids-parts.json, where `named`
// lists the names. Each part is written by its identifier from data/custom-ids.tsv.
//
//   bun scripts/build_named_parts.mjs [--check]
//
// Run after build_custom_components.mjs, which mints the identifiers, and after
// build_component_names.py, build_ids_parts.py or build_subtree_parts.mjs, which write the two files.
import { readFile, writeFile } from 'node:fs/promises'
import { formEntity, readLedger } from './lib/custom-ids.mjs'

const SOURCE = 'ids-input'
const HEADER = `# source ${SOURCE}: scripts/data/custom-editorial.json, this project's own names for parts no code point names`
const data = name => new URL(`../data/${name}`, import.meta.url)

/** @param {{ first: string, searchNames?: string[], strokes?: number }[]} rows @param {string} ledger */
export function namedParts(rows, ledger) {
  const ids = new Map(readLedger(ledger).filter(row => row.note === 'first').map(row => [row.alias, row.id]))
  return rows.filter(row => row.searchNames?.length).map(row => {
    const id = ids.get(row.first)
    if (!id) throw new Error(`custom-editorial.json: ${row.first} has no identifier; run build_custom_components.mjs first`)
    return { part: formEntity(id), id, names: row.searchNames ?? [], strokes: row.strokes ?? null }
  })
}

/** @param {string} text @param {ReturnType<typeof namedParts>} parts */
export function withNames(text, parts) {
  const lines = text.replace(/\n$/, '').split('\n').filter(line => line !== HEADER && line.split('\t')[2] !== SOURCE)
  lines.push(...parts.flatMap(({ part, id, names }) => names.map(name => [name, part, SOURCE, `name of ${id}`].join('\t'))))
  const rows = lines.filter(line => line && !line.startsWith('#')).length
  const licence = lines.findIndex(line => line.startsWith('# The file as a whole'))
  lines.splice(licence, 0, HEADER)
  return lines.join('\n').replace(/^# rows: \d+$/m, `# rows: ${rows}`) + '\n'
}

/** @param {any} document @param {ReturnType<typeof namedParts>} parts */
export function withPalette(document, parts) {
  const { named: before = {}, ...rest } = document
  const values = parts.map(({ part, strokes }) => ({ part, uses: null, strokes, derived: 0, first: null, kind: 'd' }))
  const columns = rest.columns.slice(0, rest.columns.indexOf('kind') + 1)
  return {
    ...rest,
    named: Object.fromEntries(parts.map(({ part, names }) => [part, names])),
    parts: [...rest.parts.filter(row => !(row[0] in before)), ...values.map(row => columns.map(column => row[column]))],
  }
}

if (import.meta.main) {
  const { rows } = JSON.parse(await readFile(new URL('./data/custom-editorial.json', import.meta.url), 'utf8'))
  const parts = namedParts(rows, await readFile(data('custom-ids.tsv'), 'utf8'))
  const files = {
    'component-names.tsv': text => withNames(text, parts),
    'ids-parts.json': text => JSON.stringify(withPalette(JSON.parse(text), parts)) + '\n',
  }
  for (const [name, build] of Object.entries(files)) {
    const text = await readFile(data(name), 'utf8'), next = build(text)
    if (next === text) continue
    if (process.argv.includes('--check')) throw new Error(`data/${name} is out of date; run bun scripts/build_named_parts.mjs`)
    await writeFile(data(name), next)
  }
  console.log(`${parts.length} named part(s): ${parts.map(({ id, names }) => `${id} ${names[0]}`).join(', ')}`)
}
