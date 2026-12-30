// @ts-check
// Dialectical IDS normalizer and exporter over the Han Part Index (`src/core/part-index.js`).
//
// Accepts any attested spelling in user input (`卝`, `⻀`, `艹\u{E0101}`, `艹`, `⺅`, `亻`, `⺉`, `刂`,
// `{1}`, `&X-00001;`), resolves leaves internally through the Han Part Index, and exports consistent
// NFC-safe IDS sequences in one of four dialects:
//   - `written`: preserves the exact input text.
//   - `unicode`: NFC-safe CJK Unified Ideograph without VS/radical-supplement/compatibility forms;
//                unencoded parts export as `&X-nnnnn;`, and a folded compatibility ideograph is reported
//                in `lossy`.
//   - `ivs`:     registered IVS when the part has one (e.g. `⻀`/`卝` -> `艹\u{E0101}`), a compatibility
//                ideograph the index lacks as its standardized variation sequence (既 U+FA42 -> `既\uFE00`),
//                else `unicode`; unencoded parts export as `&X-nnnnn;`.
//   - `babelstone`: `unicode` for encoded parts, `{n}` for unencoded parts when numbered (else `&X-nnnnn;`
//                   reported in `lossy`).
// None of the three has a word for an angle after ⿿: `⿿[90]` stays as written and is reported in
// `lossy`, since a reader of plain ⿿ would take it for a half turn.
import { compatibilitySequences } from './compatibility.js'
import { UNKNOWN, isNode, parse, turnAngle, variantOf, write, withoutMarks, marksOf, withMarks } from './ids.js'

/**
 * @typedef {'written' | 'unicode' | 'ivs' | 'babelstone'} IdsDialect
 * @typedef {0 | 1 | 2} BaiLevel
 * @typedef {{ dialect: 'bai', level: BaiLevel, strict?: boolean }} BaiExportOptions
 * @typedef {{ path: number[], partId: string, written: string, emitted: string, reason: string }} DialectLoss
 * @typedef {{ text: string, dialect: IdsDialect, indexVersion: number, lossy: DialectLoss[] }} DialectExport
 * @typedef {{ text: string, lossy: DialectLoss[] }} BaiExport
 * @typedef {import('./part-index.js').HanPart} HanPart
 * @typedef {ReturnType<typeof import('./part-index.js').createPartIndex>} PartIndex
 */

const UNIFIED_IDEOGRAPH = /^\p{Unified_Ideograph}$/u
const HAS_IVS = /[\u{E0100}-\u{E01EF}]$/u
const HAS_VS = /[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]$/u
const GW_ENTITY = /^&GW-[^;]+;$/
const BABELSTONE_NUM = /^\{\d+\}$/

/** Reverse Tier 2 IVS/SVS -> zi.tools regional/shape suffix table (Appendix A.2). */
const IVS_TO_BAI = new Map([
  ['才\u{E0101}', '才J'],
  ['才\u{E0100}', '才'],
  ['又\u{E0101}', '又K'],
  ['又\u{E0100}', '又'],
  ['瓜\u{E0101}', '瓜J'],
  ['瓜\u{E0100}', '瓜'],
  ['者\uFE00', '者K'],
])

/** Tier 1 leaf/subtree -> zi.tools Level 1/2 compact suffix equivalents (Appendix A.2). */
const LEAF_TO_BAI = new Map([
  ['⻍', '辶J'],
  ['⻌', '辶'],
])
const SUBTREE_TO_BAI = new Map([
  ['⿸广⿱龷灬', '庶y'],
  ['⿳土儿土', '坴J'],
])

/** @param {string} text */
const isNfcSafe = text => text === text.normalize('NFC')

/**
 * `text` NFC-safe for `dialect`. NFC folds a CJK compatibility ideograph into its unified twin and
 * drops the shape it was encoded for (艹 U+FA5E, the grass head split into 十十, becomes the joined
 * 艹). `ivs` keeps that shape as the ideograph's standardized variation sequence (艹 U+8279 U+FE01),
 * which NFC leaves alone; `unicode` and `babelstone` take the unified ideograph.
 * @param {string} text
 * @param {Exclude<IdsDialect, 'written'>} dialect
 */
const nfcSafe = (text, dialect) => (dialect === 'ivs' ? compatibilitySequences(text) : text).normalize('NFC')

const COMPATIBILITY = /^[\uF900-\uFAFF\u{2F800}-\u{2FA1F}]$/u

/** Whether NFC folds a compatibility ideograph of `text`. @param {string} text */
const foldsCompatibility = text => [...text].some(char => COMPATIBILITY.test(char) && char.normalize('NFC') !== char)

/** @param {string} text */
const isPlainUnified = text => [...text].length === 1 && UNIFIED_IDEOGRAPH.test(text) && isNfcSafe(text)

/**
 * Choose the canonical spelling for `part` in `dialect`, without ever leaving `part`.
 * @param {HanPart} part
 * @param {Exclude<IdsDialect, 'written'>} dialect
 * @returns {{ text: string, reason: string | null }}
 */
function pickSpelling(part, dialect) {
  if (part.kind === 'unencoded') {
    if (dialect === 'babelstone') {
      const num = part.spellings.find(s => BABELSTONE_NUM.test(s.text))
      if (num) return { text: num.text, reason: null }
      return { text: part.head, reason: 'no-babelstone-number' }
    }
    return { text: part.head, reason: null }
  }

  if (dialect === 'ivs') {
    const ivs = part.spellings.find(s => s.source === 'ivd' && HAS_IVS.test(s.text) && isNfcSafe(s.text))
      ?? part.spellings.find(s => HAS_IVS.test(s.text) && isNfcSafe(s.text))
    if (ivs) return { text: ivs.text, reason: null }
  }

  // `unicode`, `babelstone`, or `ivs` fallback: prefer an NFC-safe plain Unified Ideograph
  // (preferring exact tier over near tier, e.g. `亻` over `⺅`, and `卝` for `⻀`).
  const exactUnified = part.spellings.find(s => s.tier === 'exact' && isPlainUnified(s.text))
  if (exactUnified) return { text: exactUnified.text, reason: null }
  const nearUnified = part.spellings.find(s => s.tier === 'near' && isPlainUnified(s.text))
  if (nearUnified) return { text: nearUnified.text, reason: null }

  // No Unified Ideograph exists for this shape (e.g. `⺿`, `⺌`, `⺍`, `⺈`): stay inside the Part.
  const nfcHead = isNfcSafe(part.head) ? part.head : nfcSafe(part.head, dialect)
  return { text: nfcHead, reason: 'no-unified-ideograph' }
}

/**
 * Resolve a parsed IDS string into a structural tree whose leaves are Part IDs (`P-nnnnn`)
 * when indexed, or the leaf's base text otherwise. Operators and nesting stay intact.
 * @param {string} sequence
 * @param {PartIndex} index
 */
export function partTree(sequence, index) {
  const parsed = parse(sequence)
  if (parsed.problem || parsed.tree === null) {
    throw new Error(`Invalid IDS (${parsed.problem ?? 'empty'}): ${sequence}`)
  }
  /** @param {import('./ids.js').Part} node @returns {any} */
  const walk = node => {
    if (node === null) return null
    if (typeof node === 'string') {
      const bare = /** @type {string} */ (withoutMarks(node))
      const marks = marksOf(node)
      const id = index.partIdOf(bare) ?? bare
      return marks ? `${id}${marks}` : id
    }
    return {
      op: node.op,
      parts: node.parts.map(walk),
      ...(node.note ? { note: node.note } : {}),
      ...(node.marks ? { marks: node.marks } : {}),
    }
  }
  return walk(parsed.tree)
}

/**
 * Lower a Canonical GA-IDS expression to a target zi.tools / 白式 compatibility level:
 *   - `level: 0` — Plain Unicode IDS (strips `[@…]`, `[...]`, IVS/SVS, replaces `&GW-...;` with `？`)
 *   - `level: 1` — zi.tools suffix letters (`J/K/T/H/y`) + UCV (maps Tier 2 IVS and known Tier 1 folds; drops `[@…]` and Level 2 indexed brackets)
 *   - `level: 2` — zi.tools full extensions (preserves indexed `BaiModifier` `[1]`, `[1:]`; drops unmappable `[@c…]` with lossy report)
 * Throws when `strict: true` and any information would be lost.
 * @param {string} gaIds
 * @param {{ level: BaiLevel, strict?: boolean }} options
 * @returns {BaiExport}
 */
export function exportBaiIds(gaIds, { level, strict = false }) {
  const parsed = parse(gaIds)
  if (parsed.problem || parsed.tree === null) {
    throw new Error(`Invalid IDS (${parsed.problem ?? 'empty'}): ${gaIds}`)
  }
  /** @type {DialectLoss[]} */
  const lossy = []

  /** @param {import('./ids.js').Part} node @param {number[]} path @returns {import('./ids.js').Part} */
  const lower = (node, path) => {
    if (node === null) return null
    if (typeof node === 'string') {
      const bare = /** @type {string} */ (withoutMarks(node))
      const marks = marksOf(node)
      if (GW_ENTITY.test(bare)) {
        if (level === 0) {
          lossy.push({ path, partId: '', written: bare, emitted: UNKNOWN, reason: 'gw-fallback' })
          return marks ? withMarks(UNKNOWN, marks) : UNKNOWN
        }
        return node
      }
      if (level === 0) {
        const { base, variant } = variantOf(bare)
        let emitted = base
        if (variant) {
          lossy.push({ path, partId: '', written: bare, emitted: base, reason: 'bai-variant' })
        }
        if (HAS_VS.test(emitted)) {
          const stripped = emitted.replace(HAS_VS, '')
          lossy.push({ path, partId: '', written: emitted, emitted: stripped, reason: 'variation-selector' })
          emitted = stripped
        }
        return emitted === bare ? node : (marks ? withMarks(emitted, marks) : emitted)
      }
      const mappedIvs = IVS_TO_BAI.get(bare)
      if (mappedIvs) return marks ? withMarks(mappedIvs, marks) : mappedIvs
      if (HAS_VS.test(bare)) {
        const stripped = bare.replace(HAS_VS, '')
        lossy.push({ path, partId: '', written: bare, emitted: stripped, reason: 'unmapped-variation-selector' })
        return marks ? withMarks(stripped, marks) : stripped
      }
      const mappedLeaf = LEAF_TO_BAI.get(bare)
      if (mappedLeaf) return marks ? withMarks(mappedLeaf, marks) : mappedLeaf
      return node
    }

    if (level >= 1 && !node.ga && !node.note) {
      const rawSubtree = write(node)
      const folded = SUBTREE_TO_BAI.get(rawSubtree)
      if (folded) return folded
    }

    let nextNote = node.note
    if (node.note && level < 2) {
      lossy.push({ path, partId: '', written: `${node.op}[${node.note}]`, emitted: node.op, reason: 'bai-modifier' })
      nextNote = undefined
    }
    if (node.ga) {
      lossy.push({ path, partId: '', written: `${node.op}[${node.ga}]`, emitted: node.op, reason: 'ga-modifier' })
    }
    return {
      op: node.op,
      parts: node.parts.map((child, i) => lower(child, [...path, i])),
      ...(nextNote ? { note: nextNote } : {}),
      ...(node.marks ? { marks: node.marks } : {}),
    }
  }

  const nextTree = lower(parsed.tree, [])
  const text = write(nextTree)
  if (strict && lossy.length) {
    throw new Error(`Strict export failed (${lossy.length} lossy item(s), first: ${lossy[0].reason} at ${lossy[0].written})`)
  }
  return { text, lossy }
}

/**
 * Export `sequence` in `dialect` (`written`, `unicode`, `ivs`, or `babelstone`) over `index`,
 * OR lower Canonical GA-IDS to zi.tools / 白式 via `{ dialect: 'bai', level: 0 | 1 | 2, strict? }`.
 * @overload
 * @param {string} sequence
 * @param {BaiExportOptions} options
 * @returns {BaiExport}
 * @overload
 * @param {string} sequence
 * @param {IdsDialect} dialect
 * @param {PartIndex} index
 * @returns {DialectExport}
 * @param {string} sequence
 * @param {IdsDialect | BaiExportOptions} dialectOrOptions
 * @param {PartIndex} [index]
 * @returns {DialectExport | BaiExport}
 */
export function exportIds(sequence, dialectOrOptions, index) {
  if (typeof dialectOrOptions === 'object' && dialectOrOptions !== null) {
    if (dialectOrOptions.dialect !== 'bai') {
      throw new Error(`Unsupported export dialect: ${String(dialectOrOptions.dialect)}`)
    }
    return exportBaiIds(sequence, dialectOrOptions)
  }
  const dialect = dialectOrOptions
  if (!index) throw new Error('exportIds requires a PartIndex for non-bai dialects')
  if (dialect === 'written') {
    return { text: sequence, dialect, indexVersion: index.version, lossy: [] }
  }
  const parsed = parse(sequence)
  if (parsed.problem || parsed.tree === null) {
    throw new Error(`Invalid IDS (${parsed.problem ?? 'empty'}): ${sequence}`)
  }
  /** @type {DialectLoss[]} */
  const lossy = []
  /** @param {import('./ids.js').Part} node @param {number[]} path @returns {import('./ids.js').Part} */
  const rewrite = (node, path) => {
    if (node === null) return null
    if (typeof node === 'string') {
      const bare = /** @type {string} */ (withoutMarks(node))
      const marks = marksOf(node)
      const part = index.partOf(bare)
      if (!part) {
        const safe = isNfcSafe(bare) ? bare : nfcSafe(bare, dialect)
        if (dialect !== 'ivs' && foldsCompatibility(bare)) {
          lossy.push({ path, partId: '', written: bare, emitted: safe, reason: 'compatibility-ideograph' })
        }
        return marks ? withMarks(safe, marks) : safe
      }
      const picked = pickSpelling(part, dialect)
      if (picked.reason) {
        lossy.push({ path, partId: part.id, written: bare, emitted: picked.text, reason: picked.reason })
      }
      return marks ? withMarks(picked.text, marks) : picked.text
    }
    if (node.op === '⿿' && turnAngle(node.note) !== 180) {
      const turn = `⿿[${node.note}]`
      lossy.push({ path, partId: '', written: turn, emitted: turn, reason: 'turn-angle' })
    }
    if (node.ga) {
      lossy.push({ path, partId: '', written: `${node.op}[${node.ga}]`, emitted: node.op, reason: 'ga-modifier' })
    }
    return {
      op: node.op,
      parts: node.parts.map((child, i) => rewrite(child, [...path, i])),
      ...(node.note ? { note: node.note } : {}),
      ...(node.marks ? { marks: node.marks } : {}),
    }
  }
  const nextTree = rewrite(parsed.tree, [])
  const text = write(nextTree)
  return { text, dialect, indexVersion: index.version, lossy }
}
