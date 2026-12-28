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
import { isNode, parse, turnAngle, write, withoutMarks, marksOf, withMarks } from './ids.js'

/**
 * @typedef {'written' | 'unicode' | 'ivs' | 'babelstone'} IdsDialect
 * @typedef {{ path: number[], partId: string, written: string, emitted: string, reason: string }} DialectLoss
 * @typedef {{ text: string, dialect: IdsDialect, indexVersion: number, lossy: DialectLoss[] }} DialectExport
 * @typedef {import('./part-index.js').HanPart} HanPart
 * @typedef {ReturnType<typeof import('./part-index.js').createPartIndex>} PartIndex
 */

const UNIFIED_IDEOGRAPH = /^\p{Unified_Ideograph}$/u
const HAS_IVS = /[\u{E0100}-\u{E01EF}]$/u
const BABELSTONE_NUM = /^\{\d+\}$/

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
 * Export `sequence` in `dialect` (`written`, `unicode`, `ivs`, or `babelstone`), preserving
 * operators, nesting, loose marks, and Part identity.
 * @param {string} sequence
 * @param {IdsDialect} dialect
 * @param {PartIndex} index
 * @returns {DialectExport}
 */
export function exportIds(sequence, dialect, index) {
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
    return {
      ...node,
      parts: node.parts.map((child, i) => rewrite(child, [...path, i])),
    }
  }
  const nextTree = rewrite(parsed.tree, [])
  const text = write(nextTree)
  return { text, dialect, indexVersion: index.version, lossy }
}
