// Compile the zi.tools descriptions that name a character but hold a stroke chain this package
// cannot draw: pasting one resolves to the character it describes.
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { isDescription } from '../src/core/ids.js'

const revision = '2f5edf58fe49e4a0dcaba73097756c5f0172da07'
const expected = '7bd8a7c5908e027645bc688e37c8e14ebb61139eed8b4ece3e93fe37b8c756a0'
const response = await fetch(`https://raw.githubusercontent.com/yi-bai/ids/${revision}/ids_lv1.txt`)
if (!response.ok) throw new Error(`Yi Bai IDS: HTTP ${response.status}`)
const bytes = Buffer.from(await response.arrayBuffer())
if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('Yi Bai IDS: unexpected source hash')

/** A description's glyph-variant definition, the note after it. */
const DEFINITION = /\([0-9A-Za-z.,]+\)\s*$/u

/** @type {Map<string, string>} */
const entries = new Map()
for (const row of bytes.toString('utf8').split('\n')) {
  const [char, ...columns] = row.split('\t')
  if (!char || !columns.length) continue
  for (const column of columns) for (const part of column.split(';')) {
    const text = part.trim()
    if (!text.includes('#(') || isDescription(text)) continue
    if (!entries.has(text)) entries.set(text, char)
    // The same description without its trailing variant note. A pure chain like `#(S)` is not a
    // description followed by a note, so only a shortened form that still holds a chain is kept.
    const plain = text.replace(DEFINITION, '').trim()
    if (plain !== text && plain.includes('#(') && !entries.has(plain)) entries.set(plain, char)
  }
}
const lines = [`# zi.tools descriptions carrying a stroke chain, ${revision}; MIT.`]
for (const [text, char] of entries) lines.push(`${text}\t${char}`)
await writeFile(new URL('../data/zi-tools-chains.tsv.gz', import.meta.url), gzipSync(lines.join('\n') + '\n'))
console.log(`Compiled ${entries.size} descriptions`)
