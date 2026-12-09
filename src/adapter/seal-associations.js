// @ts-check
import { isSmallSeal } from './seal-data.js'

export const SEAL_ASSOCIATIONS_FORMAT = 1

/** @typedef {'source' | 'editorial' | 'derived'} SealAssociationTier */
/** @typedef {'character' | 'template'} SealComponentKind */

/**
 * @typedef {{
 *   han: string,
 *   basis: string,
 *   tier: SealAssociationTier,
 *   via?: string,
 *   count?: number,
 *   slots?: string[],
 *   examples?: string[],
 * }} SealHanLink
 */

/**
 * @typedef {{
 *   id: string,
 *   script: 'seal',
 *   kind: SealComponentKind,
 *   char?: string,
 *   mcjk?: string[],
 *   radicalHead?: boolean,
 *   radicals?: string[],
 *   radical?: string,
 *   slot?: string,
 *   uses?: number,
 *   han: SealHanLink[],
 * }} SealComponentRecord
 */

/**
 * @typedef {{
 *   seal: string,
 *   kind: SealComponentKind,
 *   char?: string,
 *   radical?: string,
 *   slot?: string,
 *   basis: string,
 *   tier: SealAssociationTier,
 *   via?: string,
 *   count?: number,
 *   slots?: string[],
 *   examples?: string[],
 * }} HanToSealMatch
 */

/**
 * @typedef {{
 *   format: number,
 *   license: string,
 *   sources: unknown[],
 *   stats: {
 *     sealComponents: number,
 *     sealCharacters: number,
 *     sealTemplates: number,
 *     hanComponents: number,
 *     associations: number,
 *     byTier: Record<string, number>,
 *   },
 *   components: Record<string, SealComponentRecord>,
 * }} SealAssociationsData
 */

/** @type {Record<SealAssociationTier, number>} */
const TIER_RANK = { source: 0, editorial: 1, derived: 2 }

/** @param {string} idOrChar */
function normalizeSealId(idOrChar) {
  if (isSmallSeal(idOrChar)) {
    const cp = idOrChar.codePointAt(0)
    return cp === undefined ? idOrChar : `u:${cp.toString(16).toUpperCase()}`
  }
  return idOrChar
}

/**
 * Build a bidirectional lookup index over `data/seal-component-associations.json.gz`.
 * Components are keyed by Small Seal identity (`u:3Dxxx` or `seal:<template_id>`),
 * with many-to-many links to modern (隸定) Han components carrying provenance tiers.
 *
 * @param {SealAssociationsData} doc
 */
export function createSealAssociations(doc) {
  if (doc.format !== SEAL_ASSOCIATIONS_FORMAT) {
    throw new Error(`Unsupported Small Seal associations format: ${doc.format}`)
  }

  /** @type {Map<string, HanToSealMatch[]>} */
  const byHan = new Map()

  for (const comp of Object.values(doc.components)) {
    for (const link of comp.han) {
      let list = byHan.get(link.han)
      if (!list) {
        list = []
        byHan.set(link.han, list)
      }
      /** @type {HanToSealMatch} */
      const match = {
        seal: comp.id,
        kind: comp.kind,
        basis: link.basis,
        tier: link.tier,
      }
      if (comp.char !== undefined) match.char = comp.char
      if (comp.radical !== undefined) match.radical = comp.radical
      if (comp.slot !== undefined) match.slot = comp.slot
      if (link.via !== undefined) match.via = link.via
      if (link.count !== undefined) match.count = link.count
      if (link.slots !== undefined) match.slots = link.slots
      if (link.examples !== undefined) match.examples = link.examples
      list.push(match)
    }
  }

  for (const list of byHan.values()) {
    list.sort((a, b) =>
      TIER_RANK[a.tier] - TIER_RANK[b.tier] ||
      (a.kind === 'character' ? 0 : 1) - (b.kind === 'character' ? 0 : 1) ||
      (b.count ?? 0) - (a.count ?? 0) ||
      (a.seal < b.seal ? -1 : a.seal > b.seal ? 1 : 0)
    )
  }

  return {
    /**
     * Look up Small Seal components associated with a Han component.
     * @param {string} han
     * @param {{ tiers?: SealAssociationTier[], kinds?: SealComponentKind[] }} [options]
     * @returns {HanToSealMatch[]}
     */
    forHan(han, options) {
      const list = byHan.get(han) ?? []
      if (!options?.tiers && !options?.kinds) return list
      const tiers = options.tiers ? new Set(options.tiers) : null
      const kinds = options.kinds ? new Set(options.kinds) : null
      return list.filter(m => (!tiers || tiers.has(m.tier)) && (!kinds || kinds.has(m.kind)))
    },

    /**
     * Look up a Small Seal component record by Unicode seal character (`𽍴`) or ID (`u:3D374`, `seal:...`).
     * @param {string} sealIdOrChar
     * @returns {SealComponentRecord | null}
     */
    forSeal(sealIdOrChar) {
      return doc.components[normalizeSealId(sealIdOrChar)] ?? null
    },

    /** @returns {SealAssociationsData['stats']} */
    stats() {
      return doc.stats
    },
  }
}

/**
 * Search-hit helper over a `createSealAssociations` index: returns labelled Small Seal ↔ Han
 * correspondences for `query` (direct `source` links plus `grapheme-family` lookup bridges).
 * @param {ReturnType<typeof createSealAssociations>} index
 * @param {string} query
 * @returns {{ char: string, label: string, lookup: boolean }[]}
 */
export function sealAssociationNames(index, query) {
  if (isSmallSeal(query)) {
    const comp = index.forSeal(query)
    if (!comp) return []
    return comp.han
      .filter(h => h.tier === 'source' || h.basis === 'grapheme-family')
      .map(h => {
        const cp = h.han.codePointAt(0)?.toString(16).toUpperCase() ?? ''
        const lookup = h.tier !== 'source'
        return { char: h.han, label: `${lookup ? 'lookup · ' : ''}CJK · U+${cp}`, lookup }
      })
  }
  const matches = index.forHan(query, { kinds: ['character'], tiers: ['source', 'editorial'] })
    .filter(m => m.char && (m.tier === 'source' || m.basis === 'grapheme-family'))
  return matches.map(m => {
    const ch = /** @type {string} */ (m.char)
    const cp = ch.codePointAt(0)?.toString(16).toUpperCase() ?? ''
    const lookup = m.tier !== 'source'
    const label = m.via ? `小篆 · ${m.via} → ${query} · U+${cp}` : `小篆 · ${query} · U+${cp}`
    return { char: ch, label: lookup ? `lookup · ${label}` : label, lookup }
  })
}
