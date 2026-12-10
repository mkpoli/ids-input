#!/usr/bin/env node
// @ts-check
// Build data/han-part-index.json.gz from Unicode Equivalent_Unified_Ideograph
// (src/core/component-identity.json), positional forms (data/positional-forms.tsv),
// CJKVI radical variants (data/component-forms.tsv), IRG UCV (data/ucv.json),
// unencoded part identifiers (data/custom-components.json.gz), and the curated
// editorial ledger (data/han-part-ledger.tsv).
//
// Pass --check to verify the built artifact and all structural invariants without writing.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CHECK = process.argv.includes('--check')

const IDENTITY_PATH = path.join(ROOT, 'src/core/component-identity.json')
const POSITIONAL_PATH = path.join(ROOT, 'data/positional-forms.tsv')
const COMPONENT_FORMS_PATH = path.join(ROOT, 'data/component-forms.tsv')
const UCV_PATH = path.join(ROOT, 'data/ucv.json')
const CUSTOM_PATH = path.join(ROOT, 'data/custom-components.json.gz')
const LEDGER_PATH = path.join(ROOT, 'data/han-part-ledger.tsv')
const OUT_PATH = path.join(ROOT, 'data/han-part-index.json.gz')

/** @param {string} hex */
const fromHex = hex => String.fromCodePoint(parseInt(hex, 16))

/** @param {string} text */
function parseTsv(text) {
  return text.split(/\r?\n/)
    .filter(line => line && !line.startsWith('#'))
    .map(line => line.split('\t'))
}

export function buildHanPartIndex() {
  const identity = JSON.parse(fs.readFileSync(IDENTITY_PATH, 'utf8'))
  const ucv = JSON.parse(fs.readFileSync(UCV_PATH, 'utf8'))
  const custom = JSON.parse(zlib.gunzipSync(fs.readFileSync(CUSTOM_PATH)).toString('utf8'))

  // 1. Read curated editorial ledger
  const ledgerRows = parseTsv(fs.readFileSync(LEDGER_PATH, 'utf8')).slice(1)
  /** @type {Map<string, { target: string, relation: string, source: string, evidence: string }>} */
  const splits = new Map()
  /** @type {Array<{ spelling: string, target: string, tier: 'exact' | 'near', source: string, evidence: string[] }>} */
  const extraSpellings = []
  /** @type {Map<string, string>} */
  const partFamilies = new Map()

  /** @type {Array<{ spelling: string, target: string, relation: string, source: string }>} */
  const extraRelations = []

  for (const [kind, spelling, target, tier, relation, source, evidence] of ledgerRows) {
    if (kind === 'split') {
      splits.set(spelling, { target, relation, source, evidence })
    } else if (kind === 'spelling') {
      extraSpellings.push({
        spelling,
        target,
        tier: tier === 'near' ? 'near' : 'exact',
        source,
        evidence: evidence && evidence !== '-' ? evidence.split(',').filter(Boolean) : [],
      })
    } else if (kind === 'family') {
      partFamilies.set(target, relation)
    } else if (kind === 'relation') {
      extraRelations.push({ spelling, target, relation, source })
    }
  }

  /** @type {Map<string, { head: string, kind: 'encoded' | 'unencoded', family?: string, spellings: Array<{ text: string, tier: 'exact' | 'near', source?: string, evidence?: string[] }> }>} */
  const byHead = new Map()
  /** @type {Map<string, string>} */
  const spellingToHead = new Map()

  /** @param {string} head @param {'encoded' | 'unencoded'} kind */
  function ensurePart(head, kind = 'encoded') {
    let part = byHead.get(head)
    if (!part) {
      part = { head, kind, spellings: [{ text: head, tier: 'exact' }] }
      if (partFamilies.has(head)) part.family = partFamilies.get(head)
      byHead.set(head, part)
      spellingToHead.set(head, head)
    }
    return part
  }

  /** @param {string} head @param {{ text: string, tier: 'exact' | 'near', source?: string, evidence?: string[] }} entry */
  function addSpelling(head, entry) {
    const part = ensurePart(head, 'encoded')
    const existing = part.spellings.find(s => s.text === entry.text)
    if (existing) {
      existing.tier = entry.tier
      if (entry.source) existing.source = entry.source
      if (entry.evidence?.length) existing.evidence = entry.evidence
    } else {
      part.spellings.push(entry)
    }
    spellingToHead.set(entry.text, head)
  }

  // 2. Seed encoded Parts from Unicode Equivalent_Unified_Ideograph families
  const spellingOverrides = new Set(extraSpellings.map(e => e.spelling))
  for (const [headHex, memberHexes] of Object.entries(identity.families)) {
    const head = fromHex(headHex)
    ensurePart(head, 'encoded')
    for (const memberHex of memberHexes) {
      const member = fromHex(memberHex)
      if (splits.has(member)) {
        const split = splits.get(member)
        const splitPart = ensurePart(member, 'encoded')
        if (split?.relation.startsWith('sibling:')) {
          splitPart.family = split.relation.slice('sibling:'.length)
        }
        continue
      }
      if (spellingOverrides.has(member)) continue
      addSpelling(head, { text: member, tier: 'exact', source: 'unicode-eui' })
    }
  }

  // 3. Apply curated spelling attachments (IVS, SVS, compatibility, near-equivalent like 卝 -> ⻀, ⺩ -> 王)
  for (const extra of extraSpellings) {
    addSpelling(extra.target, {
      text: extra.spelling,
      tier: extra.tier,
      source: extra.source,
      ...(extra.evidence.length ? { evidence: extra.evidence } : {}),
    })
  }

  // 4. Collect positional relations (NEVER merged into the same Part)
  /** @type {Array<{ type: 'positional' | 'sibling' | 'unifiable', from: string, to: string, place?: string, family?: string, ucv?: string, level?: number, source: string }>} */
  const rawRelations = []
  const seenRel = new Set()
  /** @param {typeof rawRelations[number]} rel */
  function addRelation(rel) {
    const key = `${rel.type}|${rel.from}|${rel.to}|${rel.place ?? ''}|${rel.family ?? ''}|${rel.ucv ?? ''}`
    if (seenRel.has(key)) return
    seenRel.add(key)
    rawRelations.push(rel)
  }

  for (const [place, base, form] of parseTsv(fs.readFileSync(POSITIONAL_PATH, 'utf8'))) {
    ensurePart(base, 'encoded')
    ensurePart(form, 'encoded')
    addRelation({ type: 'positional', from: base, to: form, place, source: 'positional-forms' })
  }

  // Additional standard CJKVI positional radical-variant rows
  for (const [form, base, source, detail] of parseTsv(fs.readFileSync(COMPONENT_FORMS_PATH, 'utf8')).slice(1)) {
    if (source !== 'cjkvi-variants' || !detail.startsWith('radical-variant ')) continue
    const place = detail.slice('radical-variant '.length)
    if (!['left', 'right', 'top', 'bottom', 'middle'].includes(place)) continue
    if (form === '䒑' || form === '艹') continue // editorial exceptions (䒑 is IRG 23; 艹 is ⻀ exact spelling)
    ensurePart(base, 'encoded')
    ensurePart(form, 'encoded')
    addRelation({ type: 'positional', from: base, to: form, place, source: 'cjkvi-variants' })
  }

  // Curated split and explicit relations from ledger
  for (const [spelling, info] of splits) {
    ensurePart(spelling, 'encoded')
    ensurePart(info.target, 'encoded')
    if (info.relation.startsWith('sibling:')) {
      addRelation({ type: 'sibling', from: info.target, to: spelling, family: info.relation.slice('sibling:'.length), source: info.source })
    } else if (info.relation.startsWith('positional:')) {
      addRelation({ type: 'positional', from: info.target, to: spelling, place: info.relation.slice('positional:'.length), source: info.source })
    }
  }
  for (const info of extraRelations) {
    ensurePart(info.spelling, 'encoded')
    ensurePart(info.target, 'encoded')
    if (info.relation.startsWith('sibling:')) {
      addRelation({ type: 'sibling', from: info.target, to: info.spelling, family: info.relation.slice('sibling:'.length), source: info.source })
    } else if (info.relation.startsWith('positional:')) {
      addRelation({ type: 'positional', from: info.target, to: info.spelling, place: info.relation.slice('positional:'.length), source: info.source })
    }
  }

  // Pairwise sibling links within each named family
  /** @type {Map<string, string[]>} */
  const familyHeads = new Map()
  for (const part of byHead.values()) {
    if (!part.family) continue
    const list = familyHeads.get(part.family) ?? []
    list.push(part.head)
    familyHeads.set(part.family, list)
  }
  for (const [family, heads] of familyHeads) {
    for (let i = 0; i < heads.length; i++) {
      for (let j = i + 1; j < heads.length; j++) {
        addRelation({ type: 'sibling', from: heads[i], to: heads[j], family, source: 'editorial' })
      }
    }
  }

  // 5. UCV relations between encoded parts (single-character text witnesses only)
  for (const entry of ucv.entries ?? []) {
    if (entry.kind !== 'unifiable') continue
    const texts = [...new Set((entry.forms ?? [])
      .map(f => f.text)
      .filter(t => typeof t === 'string' && [...t].length === 1 && !/[\uE000-\uF8FF]/.test(t)))]
    if (texts.length < 2) continue
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const a = spellingToHead.get(texts[i]) ?? texts[i]
        const b = spellingToHead.get(texts[j]) ?? texts[j]
        if (a === b) continue
        ensurePart(a, 'encoded')
        ensurePart(b, 'encoded')
        addRelation({ type: 'unifiable', from: a, to: b, ucv: String(entry.id), level: entry.level, source: 'irg-ucv' })
      }
    }
  }

  // 6. Unencoded parts from custom-components.json.gz (IDs and BabelStone {n} numbers only)
  /** @type {Array<{ id: string, head: string, kind: 'encoded' | 'unencoded', family?: string, spellings: Array<{ text: string, tier: 'exact' | 'near', source?: string, evidence?: string[] }> }>} */
  const parts = []
  /** @type {Map<string, string>} */
  const headToPartId = new Map()

  // Assign deterministic opaque P-nnnnn IDs: encoded parts first (sorted by head code point), then unencoded X-nnnnn
  const encodedHeads = [...byHead.keys()].sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0))
  let nextId = 1
  for (const head of encodedHeads) {
    const id = `P-${String(nextId++).padStart(5, '0')}`
    const rec = byHead.get(head)
    headToPartId.set(head, id)
    parts.push({
      id,
      head: rec.head,
      kind: 'encoded',
      ...(rec.family ? { family: rec.family } : {}),
      spellings: rec.spellings,
    })
  }

  const customForms = Object.values(custom.forms ?? {})
    .sort((a, b) => a.id.localeCompare(b.id))
  for (const form of customForms) {
    const entity = `&${form.id};`
    const id = `P-${String(nextId++).padStart(5, '0')}`
    /** @type {Array<{ text: string, tier: 'exact' | 'near', source?: string }>} */
    const spellings = [{ text: entity, tier: 'exact', source: 'ids-input' }]
    for (const name of form.names ?? []) {
      if (/^\{\d+\}$/.test(name)) {
        spellings.push({ text: name, tier: 'exact', source: 'babelstone' })
      }
    }
    headToPartId.set(entity, id)
    parts.push({ id, head: entity, kind: 'unencoded', spellings })
  }

  // Resolve relations to Part IDs
  const relations = rawRelations
    .map(rel => {
      const fromHead = spellingToHead.get(rel.from) ?? rel.from
      const toHead = spellingToHead.get(rel.to) ?? rel.to
      const fromId = headToPartId.get(fromHead)
      const toId = headToPartId.get(toHead)
      if (!fromId || !toId || fromId === toId) return null
      return {
        type: rel.type,
        from: fromId,
        to: toId,
        ...(rel.place ? { place: rel.place } : {}),
        ...(rel.family ? { family: rel.family } : {}),
        ...(rel.ucv ? { ucv: rel.ucv } : {}),
        ...(rel.level !== undefined ? { level: rel.level } : {}),
        source: rel.source,
      }
    })
    .filter(Boolean)

  // 7. Invariant checks
  const seenSpelling = new Map()
  for (const part of parts) {
    if (!part.id || !part.head || !part.spellings.length) {
      throw new Error(`Invalid part: ${JSON.stringify(part)}`)
    }
    for (const s of part.spellings) {
      if (seenSpelling.has(s.text)) {
        throw new Error(`Duplicate spelling ${s.text} in ${seenSpelling.get(s.text)} and ${part.id}`)
      }
      seenSpelling.set(s.text, part.id)
    }
  }
  // No Part may span both sides of any positional relation
  for (const [place, base, form] of parseTsv(fs.readFileSync(POSITIONAL_PATH, 'utf8'))) {
    const a = seenSpelling.get(base), b = seenSpelling.get(form)
    if (a && b && a === b) {
      throw new Error(`Positional pair (${place}: ${base}/${form}) collapsed into one Part ${a}`)
    }
  }

  return {
    format: 'ids-input/han-part-index',
    version: 1,
    licence: 'CC0-1.0',
    unicodeVersion: identity.unicodeVersion,
    counts: {
      parts: parts.length,
      encoded: encodedHeads.length,
      unencoded: customForms.length,
      spellings: seenSpelling.size,
      relations: relations.length,
    },
    parts,
    relations,
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = buildHanPartIndex()
  const json = JSON.stringify(index)
  if (CHECK) {
    if (!fs.existsSync(OUT_PATH)) {
      console.error(`Missing ${OUT_PATH}; run node scripts/build_han_part_index.mjs`)
      process.exit(1)
    }
    const existing = zlib.gunzipSync(fs.readFileSync(OUT_PATH)).toString('utf8')
    if (existing !== json) {
      console.error(`Out of date: ${OUT_PATH}; run node scripts/build_han_part_index.mjs`)
      process.exit(1)
    }
    console.log('han-part-index ok:', index.counts)
  } else {
    fs.writeFileSync(OUT_PATH, zlib.gzipSync(Buffer.from(json, 'utf8'), { level: 9 }))
    console.log('wrote', path.relative(ROOT, OUT_PATH), index.counts)
  }
}
