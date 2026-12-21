/**
 * Assign a 0-based color-group index to every unique IDS description in a row's visible cells.
 * Identical descriptions share one group index; differing descriptions receive distinct indices.
 * Groups are ordered by cell frequency descending (ties broken by first appearance), so shared
 * consensus decompositions consistently take the primary palette hues.
 *
 * @param {readonly (readonly string[])[]} cells Visible sequence lists for one character row.
 * @returns {Map<string, number>} Map from exact IDS string to 0-based color-group index.
 */
export function groupRowSequences(cells) {
  /** @type {Map<string, { count: number, first: number }>} */
  const stats = new Map()
  let order = 0
  for (const seqs of cells) {
    const seen = new Set()
    for (const s of seqs) {
      if (seen.has(s)) continue
      seen.add(s)
      const cur = stats.get(s)
      if (cur) cur.count += 1
      else stats.set(s, { count: 1, first: order++ })
    }
  }
  const sorted = [...stats.entries()].sort((a, b) => (b[1].count - a[1].count) || (a[1].first - b[1].first))
  return new Map(sorted.map(([seq], idx) => [seq, idx]))
}

/** Number of hand-tuned categorical colors defined in CSS (`--grp-0` .. `--grp-11`). */
export const PALETTE_SIZE = 12

/**
 * Inline CSS custom property `--grp-c` for a group index. Indices within the hand-tuned palette
 * resolve to `var(--grp-N)`; any overflow uses a golden-angle OKLCH hue so distinct descriptions
 * in dense rows never collide.
 *
 * @param {number} idx
 */
export const groupColorVar = idx => idx < PALETTE_SIZE
  ? `var(--grp-${idx})`
  : `oklch(58% 0.14 ${Math.round((idx * 137.508) % 360)})`
