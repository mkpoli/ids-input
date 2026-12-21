// @ts-check
// Lazy loader for the Han Part Index (`data/han-part-index.json.gz`) and dialect export helper.
import { unpack } from '@han-compose/composer'
import { download } from '@han-compose/composer/retry'
import { createPartIndex } from '../core/part-index.js'
import { exportIds } from '../core/ids-dialects.js'

/** @type {Promise<ReturnType<typeof createPartIndex>> | null} */
let index = null

/** Load `data/han-part-index.json.gz` once and return the indexed lookup table. */
export function loadPartIndex() {
  index ??= download(new URL('../../data/han-part-index.json.gz', import.meta.url))
    .then(response => response.ok ? response.arrayBuffer() : Promise.reject(new Error(response.url)))
    .then(unpack)
    .then(JSON.parse)
    .then(createPartIndex)
    .catch(error => { index = null; throw error })
  return index
}

/**
 * Format `sequence` in `dialect` (`written`, `unicode`, `ivs`, or `babelstone`) using the Han Part Index.
 * @param {string} sequence
 * @param {import('../core/ids-dialects.js').IdsDialect} dialect
 */
export async function formatDialect(sequence, dialect) {
  return exportIds(sequence, dialect, await loadPartIndex())
}
