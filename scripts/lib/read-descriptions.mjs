// @ts-check
// Descriptions read by eye (`data/read-descriptions.tsv`) for glyphs GlyphWiki draws from strokes.
import { createHash } from 'node:crypto'

/** The mark of a glyph's row in the dump. @param {string} row */
export const rowMark = row => createHash('sha256').update(row).digest('hex').slice(0, 12)

/**
 * @param {string} text `character<TAB>glyph<TAB>description<TAB>spelling<TAB>row[<TAB>registered]`, `#` lines its header.
 * @returns {Map<string, { description: string, row: string, registered: string }>} By character and glyph.
 */
export function readReadings(text) {
  const readings = new Map()
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const [character, glyph, description, , row, registered = ''] = line.split('\t')
    readings.set(`${character}\t${glyph}`, { description, row, registered })
  }
  return readings
}

/**
 * The reading in place of the description found, where the glyph's row is the one that was read and
 * the glyph is drawn from strokes, or the reading was checked against the registered glyph.
 * @template {{ description: string, how: string, glyph: string }} T
 * @param {string} sequence @param {T} found @param {ReturnType<typeof readReadings>} readings
 * @param {(glyph: string) => string | undefined} rowOf
 * @returns {T | { description: string, how: 'read', glyph: string }}
 */
export function withReading(sequence, found, readings, rowOf) {
  const reading = readings.get(`${String.fromCodePoint(/** @type {number} */ (sequence.codePointAt(0)))}\t${found.glyph}`)
  if (!reading || (found.how !== 'drawn' && !reading.registered) || rowMark(rowOf(found.glyph) ?? '') !== reading.row) return found
  return { description: reading.description, how: 'read', glyph: found.glyph }
}
