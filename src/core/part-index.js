// @ts-check
// Runtime lookup over the Han Part Index (`data/han-part-index.json.gz`).
// One Part (`P-nnnnn`) is one compositional shape and the unit of cut sharing,
// mapping to one or more Unicode spellings (`exact` or `near`) or unencoded `&X-nnnnn;` IDs.

/**
 * @typedef {{ text: string, tier: 'exact' | 'near', source?: string, evidence?: string[] }} PartSpelling
 * @typedef {{ id: string, head: string, kind: 'encoded' | 'unencoded', family?: string, spellings: PartSpelling[] }} HanPart
 * @typedef {{ type: 'positional' | 'sibling' | 'unifiable', from: string, to: string, place?: string, family?: string, ucv?: string, level?: number, source: string }} PartRelation
 * @typedef {{ format: string, version: number, licence?: string, unicodeVersion?: string, counts?: Record<string, number>, parts: HanPart[], relations: PartRelation[] }} HanPartIndexData
 */

/**
 * Index `data` for fast lookup by Part ID, spelling, cut-sharing head, and inter-part relations.
 * @param {HanPartIndexData} data
 */
export function createPartIndex(data) {
  /** @type {Map<string, HanPart>} */
  const byId = new Map()
  /** @type {Map<string, HanPart>} */
  const bySpelling = new Map()
  /** @type {Map<string, PartSpelling>} */
  const spellingRecord = new Map()
  /** @type {Map<string, PartRelation[]>} */
  const byPartRelations = new Map()

  for (const part of data.parts ?? []) {
    byId.set(part.id, part)
    for (const s of part.spellings) {
      if (bySpelling.has(s.text)) {
        throw new Error(`Duplicate spelling ${s.text} in ${bySpelling.get(s.text)?.id} and ${part.id}`)
      }
      bySpelling.set(s.text, part)
      spellingRecord.set(s.text, s)
    }
  }

  for (const rel of data.relations ?? []) {
    for (const id of [rel.from, rel.to]) {
      const list = byPartRelations.get(id)
      if (list) list.push(rel)
      else byPartRelations.set(id, [rel])
    }
  }

  /** @param {string} id */
  const byPartId = id => byId.get(id) ?? null
  /** @param {string} text */
  const partOf = text => bySpelling.get(text) ?? null
  /** @param {string} text */
  const partIdOf = text => bySpelling.get(text)?.id ?? null
  /** @param {string} text */
  const spellingTier = text => spellingRecord.get(text)?.tier ?? null
  /** @param {string} text */
  const partKeyOf = text => bySpelling.get(text)?.head ?? text
  /** @param {string} a @param {string} b */
  const samePart = (a, b) => {
    if (a === b) return true
    const pa = bySpelling.get(a), pb = bySpelling.get(b)
    return Boolean(pa && pb && pa.id === pb.id)
  }
  /** @param {string} idOrSpelling @param {'positional' | 'sibling' | 'unifiable'} [type] */
  const relationsOf = (idOrSpelling, type) => {
    const id = byId.has(idOrSpelling) ? idOrSpelling : bySpelling.get(idOrSpelling)?.id
    if (!id) return []
    const list = byPartRelations.get(id) ?? []
    return type ? list.filter(r => r.type === type) : list
  }

  return Object.freeze({
    format: data.format,
    version: data.version,
    unicodeVersion: data.unicodeVersion ?? null,
    parts: data.parts,
    relations: data.relations,
    byPartId,
    partOf,
    partIdOf,
    spellingTier,
    partKeyOf,
    samePart,
    relationsOf,
  })
}
