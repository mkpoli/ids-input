// @ts-check
import { isSmallSeal } from './seal-data.js'

export const SEAL_IDS_FORMAT = 'ids-input/seal-ids@1'

/** @typedef {'editorial' | 'derived'} SealIdsTier */

/**
 * @typedef {{
 *   char: string,
 *   ids: string,
 *   tier: SealIdsTier,
 *   basis: string,
 *   minSim: number,
 *   modern: string,
 * }} SealIdsRow
 */

/**
 * Parse `data/seal-ids.tsv.gz` text into structured rows with provenance and similarity metadata.
 * @param {string} text
 * @returns {SealIdsRow[]}
 */
export function readSealIdsMeta(text) {
  /** @type {SealIdsRow[]} */
  const rows = []
  let headerChecked = false
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue
    if (line.startsWith('#')) {
      if (line.startsWith('# format=')) {
        headerChecked = true
        const fmt = line.slice('# format='.length).trim()
        if (fmt !== SEAL_IDS_FORMAT) throw new Error(`Unsupported Small Seal IDS format: ${fmt}`)
      }
      continue
    }
    if (line.startsWith('char\t')) continue
    const [char = '', ids = '', tier = '', basis = '', simStr = '0', modern = ''] = line.split('\t')
    if (!isSmallSeal(char) || !ids) continue
    if (tier !== 'editorial' && tier !== 'derived') continue
    const minSim = Number(simStr)
    rows.push({ char, ids, tier, basis, minSim: Number.isFinite(minSim) ? minSim : 0, modern })
  }
  if (!headerChecked && rows.length === 0 && text.trim()) {
    throw new Error('Unsupported Small Seal IDS format: missing header')
  }
  return rows
}

/**
 * Parse `data/seal-ids.tsv.gz` text into an IDS lookup table (`Map<char, Sequence[]>`).
 * Every entry is tagged with `sources: ['sealie']` so callers can distinguish cut-derived
 * descriptions from CHISE Jiguge `source` rows.
 *
 * @param {string} text
 * @param {{ tiers?: SealIdsTier[], minSim?: number }} [options]
 * @returns {Map<string, import('../core/decompose.js').Sequence[]>}
 */
export function parseSealIdsTable(text, options) {
  const tiers = options?.tiers ? new Set(options.tiers) : null
  const minSim = options?.minSim ?? -Infinity
  /** @type {Map<string, import('../core/decompose.js').Sequence[]>} */
  const map = new Map()
  for (const row of readSealIdsMeta(text)) {
    if (tiers && !tiers.has(row.tier)) continue
    if (row.minSim < minSim) continue
    const list = map.get(row.char) ?? []
    if (!list.some(item => item.text === row.ids)) {
      list.push({ text: row.ids, regions: '', sources: ['sealie'] })
    }
    map.set(row.char, list)
  }
  return map
}
