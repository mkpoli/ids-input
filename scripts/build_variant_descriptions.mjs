#!/usr/bin/env bun
// A description for every variation sequence of an ideograph: the sequences of the Ideographic
// Variation Database and the standardized ones of the CJK compatibility ideographs, each described
// from the glyph GlyphWiki registers for it (`scripts/lib/variant-descriptions.mjs`).
//
//   bun scripts/build_variant_descriptions.mjs --ivd IVD_Sequences.txt \
//     --standardized StandardizedVariants.txt --dump <folder of GlyphWiki's dump>
//
// The folder holds `dump_newest_only.txt` and `dump_all_versions.txt` of https://glyphwiki.org/dump.tar.gz.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'
import { readReadings, withReading } from './lib/read-descriptions.mjs'
import { createFollower, referencesOf } from './lib/glyph-revisions.mjs'
import { comparedWith, createDescriber, glyphName, glyphOf, rowsOf } from './lib/variant-descriptions.mjs'

const { values } = parseArgs({ options: { ivd: { type: 'string' }, standardized: { type: 'string' }, dump: { type: 'string' }, out: { type: 'string' } } })
for (const flag of ['ivd', 'standardized', 'dump']) if (!values[/** @type {'ivd'} */ (flag)]) throw Error(`Missing --${flag}`)
const data = (/** @type {string} */ name) => new URL(`../data/${name}`, import.meta.url)
const sha256 = (/** @type {Buffer} */ bytes) => createHash('sha256').update(bytes).digest('hex')

// The sequences, in the registry's order, then the standardized ones.
const ivd = await readFile(/** @type {string} */ (values.ivd))
const standardized = await readFile(/** @type {string} */ (values.standardized))
const sequence = (/** @type {string} */ points) => points.trim().split(/\s+/).map(point => String.fromCodePoint(parseInt(point, 16))).join('')
/** @type {Map<string, string[]>} Each sequence with what registers it. */
const sequences = new Map()
for (const line of ivd.toString('utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue
  const [points, collection, id] = line.split(';').map(field => field.trim())
  const written = sequence(points)
  sequences.set(written, [...sequences.get(written) ?? [], `${collection}:${id}`])
}
const registered = sequences.size
/** @type {Map<string, string>} Each compatibility ideograph's standardized sequence. */
const compatibility = new Map()
for (const line of standardized.toString('utf8').split('\n')) {
  const [points, description] = line.split(';').map(field => field.trim())
  if (line.startsWith('#') || !description?.startsWith('CJK COMPATIBILITY IDEOGRAPH-')) continue
  sequences.set(sequence(points), [`Unicode:U+${description.slice(28)}`])
  compatibility.set(String.fromCodePoint(parseInt(description.slice(28), 16)), sequence(points))
}

// GlyphWiki's rows for the sequences and for every glyph they place, read in passes over the dump,
// then the older revisions those rows place and the glyphs the revisions place in turn.
const dump = join(/** @type {string} */ (values.dump), 'dump_newest_only.txt')
const versions = join(/** @type {string} */ (values.dump), 'dump_all_versions.txt')
/** @type {Map<string, { related: string, data: string }>} */
const known = new Map()
/** @type {Map<string, string>} Rows by `name@revision`. */
const revisions = new Map()
// Each character's plain glyph and its glyphs for a place in a character come with them: a
// component's form is told against those.
const PLAIN = /^u[0-9a-f]{4,6}(?:-\d{2})?$/
/** @param {string} file @param {(name: string, related: string, row: string) => void} read */
const eachRow = async (file, read) => {
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    const [name, related, row] = line.split('|').map(field => field.trim())
    if (row !== undefined) read(name.replace('\\@', '@'), related, row)
  }
}
/** Reads the wanted glyphs and every glyph they place. @param {Set<string>} wanted @param {boolean} [plain] */
const readGlyphs = async (wanted, plain = false) => {
  for (let pass = 0; wanted.size || plain && !pass; pass++) {
    /** @type {Set<string>} */ const next = new Set()
    await eachRow(dump, (name, related, row) => {
      if (known.has(name) || !wanted.has(name) && (pass || !plain || !PLAIN.test(name))) return
      known.set(name, { related, data: row })
      for (const inner of [...referencesOf(row).map(glyphOf), ...comparedWith(name)]) if (!known.has(inner) && !wanted.has(inner)) next.add(inner)
    })
    wanted = next
  }
}
await readGlyphs(new Set([...sequences.keys()].map(glyphName)), true)
/** @type {Set<string>} */ const sought = new Set()
for (;;) {
  const wanted = new Set([...[...known.values()].map(glyph => glyph.data), ...revisions.values()].flatMap(referencesOf).filter(reference => reference.includes('@') && !sought.has(reference)))
  if (!wanted.size) break
  /** @type {Set<string>} */ const placed = new Set()
  for (const reference of wanted) sought.add(reference)
  await eachRow(versions, (name, _, row) => {
    if (!wanted.has(name)) return
    revisions.set(name, row)
    for (const reference of referencesOf(row)) placed.add(glyphOf(reference))
  })
  await readGlyphs(new Set([...placed].filter(name => !known.has(name))))
}

/** The glyphs the sequences reach, a placed reference followed by `follow`. @param {(reference: string) => string} follow */
const reached = follow => {
  /** @type {typeof known} */ const glyphs = new Map()
  const queue = [...sequences.keys()].map(glyphName).concat([...known.keys()].filter(name => PLAIN.test(name)))
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    const glyph = known.get(name)
    if (!glyph || glyphs.has(name)) continue
    glyphs.set(name, glyph)
    queue.push(...rowsOf(glyph.data, follow).placed.map(placed => placed.name), ...comparedWith(name))
  }
  return glyphs
}

// The characters' descriptions: BabelStone's with the sources each describes, then Yi Bai's.
/** @type {Map<string, { text: string, sources: string }[]>} */
const tables = new Map()
for (const name of ['babelstone-ids.tsv.gz', 'yi-bai-ids.tsv.gz']) {
  for (const line of gunzipSync(await readFile(data(name))).toString('utf8').split('\n')) {
    const [char, written] = line.split('\t')
    if (!written || line.startsWith('#')) continue
    const held = tables.get(char) ?? []
    for (const entry of written.split(' ').filter(Boolean)) {
      // The sources a description is of: BabelStone's letters, without its bracketed virtual ones.
      const [, text, tag = ''] = /^(.*?)(?:\(([^)]*)\))?$/.exec(entry) ?? []
      const sources = /^[A-Z[\]]+$/.test(tag) ? tag.replace(/\[[^\]]*\]/g, '') : ''
      if (text && !held.some(found => found.text === text)) held.push({ text, sources })
    }
    tables.set(char, held)
  }
}
/** @param {string} char @param {string} [source] */
const descriptionsOf = (char, source) => {
  const held = tables.get(char) ?? []
  return (source ? [...held.filter(found => found.sources.includes(source)), ...held.filter(found => !found.sources.includes(source))] : held).map(found => found.text)
}
const ucv = JSON.parse(await readFile(data('ucv.json'), 'utf8'))
/** @param {(reference: string) => string} follow */
const describer = follow => createDescriber(reached(follow), descriptionsOf, ucv, compatibility, follow)
const describe = describer(glyphOf), describeFollowed = describer(createFollower(known, revisions))
/** Whether a description holds no form letter, UCV form or GlyphWiki name. @param {string} text */
const isPlain = text => !/&GW-|[A-Z]|q\d/.test(text.replace(/&CDP-[^;]+;/g, ''))
/** How many operators a description holds. @param {string} text */
const operators = text => text.match(/[\u2FF0-\u2FFF\u31EF]/g)?.length ?? 0
const readings = readReadings(await readFile(data('read-descriptions.tsv'), 'utf8'))

/** @type {Record<string, number>} */
const counts = {}
const rows = []
for (const [written] of sequences) {
  const described = describe(written)
  if (!described) { counts.unregistered = (counts.unregistered ?? 0) + 1; continue }
  const read = withReading(written, described, readings, name => known.get(name)?.data)
  // A form an older revision gives is written where plain components say it in no more parts.
  const followed = describeFollowed(written)
  const found = read.how !== 'read' && followed && followed.how !== 'drawn' && isPlain(followed.description) && operators(followed.description) <= operators(read.description) ? followed : read
  counts[found.how] = (counts[found.how] ?? 0) + 1
  rows.push([written, found.description, found.how, found.glyph].join('\t'))
}
const modified = (await stat(dump)).mtime.toISOString().slice(0, 10)
const header = [
  `# Descriptions of variation sequences: ${registered} of the Ideographic Variation Database and ${sequences.size - registered} standardized ones of CJK compatibility ideographs.`,
  `# IVD_Sequences.txt sha256:${sha256(ivd)}; StandardizedVariants.txt sha256:${sha256(standardized)}; GlyphWiki dump of ${modified}.`,
  '# sequence<TAB>description<TAB>how<TAB>glyph. how: named, composed, placed (the description is the sequence\'s own); read (its own, read by eye); drawn (the character\'s: the glyph is drawn from strokes or its components fit no description).',
]
const out = values.out ?? data('variant-descriptions.tsv.gz')
await writeFile(out, gzipSync([...header, ...rows].join('\n') + '\n', { level: 9 }))
console.log(JSON.stringify({ sequences: sequences.size, glyphs: known.size, revisions: revisions.size, ...counts }))
