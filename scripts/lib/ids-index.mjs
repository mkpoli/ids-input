// The index a share card names its character from: an IDS to the character it describes.
import { isSupersededDescription } from '../../src/core/ids-disambiguations.js'

const CORPUS_STATUSES = new Set(['ready', 'unresolved', 'unsupported'])
const UCS_SUBJECT = /^ucs:([0-9A-Fa-f]{4,6})$/

/** @param {string} id */
function sourceRank(id) {
  if (id === 'babelstone') return 0
  if (id === 'ids-project') return 1
  if (id.startsWith('chise')) return 2
  if (id === 'yibai-lv1' || id === 'yibai-lv2') return 3
  return 4
}

/**
 * BabelStone's table first, then the merged `ids-corpus.json.gz` catalogue (curated project rows,
 * CHISE including Ext J, and Yi Bai dot-free rows), then the editorial descriptions of the scripts
 * those leave out. A row such as `鎶\t⿰釒哥(GTJV)` is 鎶 under ⿰釒哥; it may list several
 * descriptions, each followed by the regions that record it, and the first character listed for a
 * description stays its own.
 * @param {string} table
 * @param {{ parts: { part: string, ids?: string | null }[] }[]} [editorial]
 * @param {{ sources?: { id?: string }[], descriptions?: { columns?: string[], rows?: any[][] } } | null} [corpus]
 * @returns {{ index: Record<string, string>, rows: number }}
 */
export function buildIdsIndex(table, editorial = [], corpus = null) {
  /** @type {Record<string, string>} */
  const index = {}
  let rows = 0
  for (const line of table.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const [char, written] = line.split('\t')
    if (!char || !written) continue
    rows++
    for (const listed of written.split(' ')) {
      const ids = listed.replace(/\([A-Z]+\)$/, '')
      if (ids && !isSupersededDescription(char, ids)) index[ids] ??= char
    }
  }
  if (corpus?.descriptions?.columns && corpus?.descriptions?.rows) {
    const columns = corpus.descriptions.columns
    const subjectAt = columns.indexOf('subject')
    const textAt = columns.indexOf('text')
    const provAt = columns.indexOf('prov')
    const statusAt = columns.indexOf('status')
    const ranks = (corpus.sources ?? []).map(source => sourceRank(String(source?.id ?? '')))
    /** @type {[number, number, string, string][]} */
    const candidates = []
    for (const row of corpus.descriptions.rows) {
      if (!CORPUS_STATUSES.has(row[statusAt])) continue
      const match = UCS_SUBJECT.exec(String(row[subjectAt] ?? ''))
      if (!match) continue
      const text = String(row[textAt] ?? '')
      if (!text || text.includes('.')) continue
      const cp = parseInt(match[1], 16)
      const char = String.fromCodePoint(cp)
      if (text === char || isSupersededDescription(char, text)) continue
      let rank = 99
      for (const idx of row[provAt] ?? []) {
        const r = ranks[idx] ?? 99
        if (r < rank) rank = r
      }
      candidates.push([rank, cp, text, char])
    }
    candidates.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    for (const [, , text, char] of candidates) index[text] ??= char
  }
  for (const { parts } of editorial) for (const { part, ids } of parts) if (ids) index[ids] ??= part
  return { index, rows }
}
