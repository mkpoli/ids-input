// @ts-check
// The appendix's table: one row per form no code point names, gathered from
// `data/custom-components.json.gz`, and the test a query puts to a row.
import { unalias } from '../../src/core/aliases.js'
import { customKind, customLength, isCustom, isSequence } from '../../src/core/index.js'
import { matchFormStrokeOrder, matchesStrokeCount } from './unencoded-strokes.js'

/**
 * @typedef {'babelstone' | 'chise' | 'zi-tools'} Notation
 * @typedef {{ text: string, source: Notation | 'unnamed', description?: string }} FormName
 * @typedef {{ in: Notation, text: string, status: 'confirmed' | 'candidate', count: number, characters: string[], id?: string }} FormEquivalent
 * @typedef {{ in: Notation, text: string, attested: boolean, status?: 'confirmed' | 'candidate', of?: string }} FormSpelling A description of a character in one notation: the table's own, or derived from `of`.
 * @typedef {{ char: string, spellings: FormSpelling[] }} FormCharacter A character that names the form, with each way it is written.
 * @typedef {object} FormRow
 * @property {string} id The form's identifier, X-00053.
 * @property {number} number
 * @property {string} shown What is drawn for it: a name, or its expression.
 * @property {FormName[]} names
 * @property {string[]} subtractions The form as a character less its other parts, ㇯馬灬.
 * @property {{ text: string, in: Notation, basis: 'editorial', reason?: string }} [character] The encoded character the form is read as, 𢎘z: no table says so.
 * @property {{ id: string, relation: 'confirmed' | 'candidate' | 'arrangement' }[]} of The forms an unnamed one was found for.
 * @property {FormEquivalent[]} equivalents
 * @property {{ other: string, note: string }[]} yours
 * @property {number} uses
 * @property {string} usedIn
 * @property {FormCharacter[]} derived
 * @property {'confirmed' | 'candidate' | 'editorial' | 'none'} status
 * @property {string} hay Everything a query may match, lower case.
 * @property {string} [foldedHay] `hay` with component variants folded via `component-forms.tsv`.
 */

/** Fold every character in `text` through `forms`. @param {string} text @param {Map<string, string>} forms */
const foldText = (text, forms) => {
  let out = ''
  for (const ch of text) out += forms.get(ch) ?? ch
  return out
}

/** A reader's pair side as the table writes it: bsp:7 as {7}, chise:CDP-8BD0 as &CDP-8BD0;, a code
 * point as its character. @param {string} cid @returns {string} */
export function sideText(cid) {
  const [scheme, rest = ''] = cid.split(/:(.*)/s)
  if (scheme === 'bsp') return `{${rest}}`
  if (scheme === 'chise') return `&${rest};`
  if (scheme === 'ucs') { const point = parseInt(rest, 16); return Number.isFinite(point) ? String.fromCodePoint(point) : cid }
  return cid
}

/**
 * @param {import('../../src/core/custom-components.js').CustomComponentsData & { characters?: (FormDerived & { ids?: string[] })[] }} doc
 * @param {{ a: string, b: string, note: string }[]} [mine]
 * @param {{ forms?: Map<string, string> | null }} [options]
 * @returns {FormRow[]}
 */
export function formRows(doc, mine = [], { forms = null } = {}) {
  const by = new Map(doc.components.map(row => [row.text, row]))
  // Each character once per form, with every notation it is written in: a table's own description
  // and what follows from another table's stand side by side, the derived one saying what from.
  /** @type {Map<string, Map<string, Map<string, FormSpelling>>>} */
  const gathered = new Map()
  /** @param {string} id @param {string} char @param {FormSpelling} spelling */
  const spell = (id, char, spelling) => {
    const chars = gathered.get(id) ?? new Map()
    gathered.set(id, chars)
    const spellings = chars.get(char) ?? new Map()
    chars.set(char, spellings)
    const key = `${spelling.in}\0${spelling.text}`, seen = spellings.get(key)
    if (!seen || (spelling.attested && !seen.attested)) spellings.set(key, spelling)
  }
  for (const row of /** @type {any[]} */ (doc.characters ?? [])) for (const id of row.ids ?? []) {
    spell(id, row.char, row.attested ? { in: row.in, text: row.text, attested: true }
      : { in: row.in, text: row.text, attested: false, status: row.status === 'verified' ? 'confirmed' : 'candidate', of: row.of })
    // What a substitution starts from is the other table's own description.
    if (row.basis === 'substitution') spell(id, row.char, { in: row.from, text: row.of, attested: true })
  }
  const ORDER = ['babelstone', 'chise', 'zi-tools']
  /** @type {Map<string, FormCharacter[]>} */
  const derived = new Map([...gathered].map(([id, chars]) => [id, [...chars].map(([char, spellings]) => ({
    char, spellings: [...spellings.values()].sort((a, b) => Number(b.attested) - Number(a.attested) || ORDER.indexOf(a.in) - ORDER.indexOf(b.in) || (a.text < b.text ? -1 : 1)),
  }))]))
  // Where an unnamed form comes from: the forms it was found for.
  /** @type {Map<string, { id: string, relation: 'confirmed' | 'candidate' | 'arrangement' }[]>} */
  const origin = new Map()
  /** @param {string | undefined} to @param {string | undefined} id @param {'confirmed' | 'candidate' | 'arrangement'} relation */
  const point = (to, id, relation) => {
    if (!to || !id || to === id) return
    const list = origin.get(to) ?? []
    origin.set(to, list)
    if (!list.some(other => other.id === id && other.relation === relation)) list.push({ id, relation })
  }
  for (const row of doc.components) for (const item of /** @type {any[]} */ (row.equivalents)) {
    if (item.basis !== 'difference') continue
    // Two forms of one source may share a confirmed expression; it is then neither's own name.
    if (!isCustom(item.text)) point(item.id, row.id, item.status === 'verified' ? 'confirmed' : 'candidate')
    for (const other of item.arrangements ?? []) point(other.id, row.id, 'arrangement')
  }
  /** @type {Map<string, string>} */
  const reasons = new Map((/** @type {any} */ (doc).editorial ?? []).map((/** @type {any} */ row) => [row.component, row.reason]))
  const pairs = mine.map(pair => ({ a: sideText(pair.a), b: sideText(pair.b), note: pair.note }))
  return (doc.forms ?? []).map(form => {
    const named = form.names.flatMap(name => by.get(name) ?? [])
    /** @type {FormName[]} */
    const names = named.length
      ? named.map(row => ({ text: row.text, source: /** @type {Notation} */ (row.source), ...(row.description ? { description: row.description } : {}) }))
      : form.names.map((text, at) => ({ text, source: /** @type {const} */ ('unnamed'), ...(at === 0 && form.description ? { description: form.description } : {}) }))
    /** @type {Map<string, FormEquivalent>} */
    const equal = new Map()
    for (const row of named) for (const item of /** @type {any[]} */ (row.equivalents)) {
      // Another name of this same form is listed among its names.
      if (item.id === form.id && isCustom(item.text)) continue
      const key = `${item.in}\0${item.text}`, status = item.status === 'verified' ? 'confirmed' : 'candidate'
      const seen = equal.get(key)
      // Two names of the form may give the same equivalent: the characters behind both count.
      const characters = [...new Set([...(seen?.characters ?? []), ...item.characters])]
      equal.set(key, { in: item.in, text: item.text, status: seen?.status === 'confirmed' ? 'confirmed' : status,
        count: Math.max(seen?.count ?? 0, item.count, characters.length), characters, ...(item.id ?? seen?.id ? { id: item.id ?? seen?.id } : {}) })
    }
    const equivalents = [...equal.values()].sort((a, b) => Number(b.status === 'confirmed') - Number(a.status === 'confirmed') || b.count - a.count)
    const subtractions = [...new Set([...named.flatMap(row => /** @type {{ subtractions?: string[] }} */ (row).subtractions ?? []), ...(form.subtractions ?? [])])]
    const of = origin.get(form.id) ?? []
    // The character one of the form's names is read as, with what that reading rests on.
    const reader = named.find(row => row.character)
    const reason = reader && reasons.get(reader.text)
    const character = reader?.character ? { text: reader.character.text, in: /** @type {Notation} */ (reader.character.in), basis: reader.character.basis, ...(reason ? { reason } : {}) } : undefined
    // A name is matched whatever its case was typed in; two pairs to one other side are one line.
    const lower = form.names.map(name => name.toLowerCase())
    /** @type {Map<string, { other: string, note: string }>} */
    const paired = new Map()
    for (const pair of pairs) {
      const other = lower.includes(pair.a.toLowerCase()) ? pair.b : lower.includes(pair.b.toLowerCase()) ? pair.a : null
      if (other === null) continue
      const seen = paired.get(other)
      paired.set(other, { other, note: [seen?.note, pair.note].filter(Boolean).join(' · ') })
    }
    const mineHere = [...paired.values()]
    const usedIn = [...new Set([...named.flatMap(row => [.../** @type {string} */ (/** @type {any} */ (row).usedIn ?? row.examples.join(''))]), ...[...(form.usedIn ?? '')]])].join('')
    const status = named.length > 1 || equivalents.some(item => item.status === 'confirmed') || of.some(other => other.relation === 'confirmed') ? 'confirmed' : equivalents.length || of.length ? 'candidate' : character || form.editorial ? 'editorial' : 'none'
    const mentions = derived.get(form.id) ?? []
    const hay = [form.id, `&${form.id};`, ...subtractions, character?.text ?? '', ...names.flatMap(name => [name.text, name.description ?? '']),
      ...equivalents.flatMap(item => [item.text, item.characters.join(''), item.id ?? '']), ...of.map(other => other.id),
      usedIn, ...mentions.flatMap(row => [row.char, ...row.spellings.map(one => one.text)]), ...mineHere.flatMap(pair => [pair.other, pair.note])].join('\n').toLowerCase()
    const foldedHay = forms ? foldText(hay, forms) : undefined
    return {
      id: form.id, number: Number(form.id.slice(2)), shown: named.find(row => row.draw)?.text ?? form.draw ?? form.names[0], names, subtractions, ...(character ? { character } : {}), of, equivalents, yours: mineHere,
      uses: [...usedIn].length, usedIn, derived: mentions, status: /** @type {FormRow['status']} */ (status), hay, ...(foldedHay !== undefined ? { foldedHay } : {}),
    }
  }).sort((a, b) => a.number - b.number)
}

/** A query as the terms a row must all hold: split at spaces, lower case, an identifier written
 * &X-00053; read as X-00053. @param {string} query @returns {string[]} */
export const querySummary = query => query.trim().toLowerCase().split(/[\s　]+/u).filter(Boolean).map(term => /^&x-\d+;$/.test(term) ? term.slice(1, -1) : term)

/** Whether a single query term matches `row`, supporting ID shorthand (`X-53`), Unicode code points
 * (`U+9E1F`), ASCII operator aliases (`su馬灬`), component-form folding (`水` ↔ `氵`), and multi-character
 * CJK component runs (`馬灬`).
 * @param {FormRow} row @param {string} term @param {Map<string, string> | null} forms */
function matchesTerm(row, term, forms) {
  if (row.hay.includes(term)) return true
  const shortId = /^x-?(\d+)$/.exec(term)
  if (shortId) {
    const padded = `x-${shortId[1].padStart(5, '0')}`
    if (row.id.toLowerCase() === padded) return true
  }
  const codePoint = /^u\+([0-9a-f]{1,6})$/.exec(term)
  if (codePoint) {
    const hex = codePoint[1]
    if (row.hay.includes(`(${hex})`)) return true
    const cp = parseInt(hex, 16)
    if (cp <= 0x10ffff) {
      const char = String.fromCodePoint(cp)
      if (row.hay.includes(char)) return true
      if (forms && row.foldedHay && row.foldedHay.includes(forms.get(char) ?? char)) return true
    }
  }
  if (term !== 'or') {
    const expanded = unalias(term)
    if (expanded !== term) {
      if (row.hay.includes(expanded)) return true
      if (forms && row.foldedHay && row.foldedHay.includes(foldText(expanded, forms))) return true
    }
  }
  const chars = [...term]
  const hasNonAscii = chars.some(ch => (ch.codePointAt(0) ?? 0) > 0x7f)
  if (hasNonAscii) {
    const folded = forms && row.foldedHay ? foldText(term, forms) : null
    if (folded && row.foldedHay && row.foldedHay.includes(folded)) return true
    if (!/[&{#]/.test(term) && !isSequence(term)) {
      if (chars.length > 1 && chars.every(ch => (ch.codePointAt(0) ?? 0) > 0x7f)) {
        const hay = folded && row.foldedHay ? row.foldedHay : row.hay
        const check = folded ? [...folded] : chars
        if (check.every(ch => hay.includes(ch))) return true
      }
    }
  }
  return false
}

/**
 * Whether a row answers a query and active filters.
 * @param {FormRow} row @param {string[]} terms
 * @param {'all' | Notation | 'unnamed' | 'yours'} source @param {'any' | 'confirmed' | 'candidate' | 'editorial' | 'none'} status
 * @param {{ forms?: Map<string, string> | null, strokeInfo?: import('./unencoded-strokes.js').FormStrokeInfo, strokes?: number | 'tail' | 'unknown' | null, order?: string }} [options]
 */
export function matches(row, terms, source, status, options = {}) {
  if (status !== 'any' && row.status !== status) return false
  if (source === 'yours' ? !row.yours.length : source !== 'all' && !row.names.some(name => name.source === source)) return false
  if (options.strokes != null && !matchesStrokeCount(options.strokeInfo?.strokes, options.strokes)) return false
  if (options.order && matchFormStrokeOrder(options.strokeInfo, options.order) === null) return false
  const forms = options.forms ?? null
  return terms.every(term => matchesTerm(row, term, forms))
}

/** The notation a custom component is written in, as the table names its sources. */
const NOTATION = /** @type {const} */ ({ numbered: 'babelstone', entity: 'chise', chain: 'zi-tools' })

/**
 * A description as the runs the table writes: text as it is, and each custom component on its
 * own with its notation and, where `idOf` knows it, the form it is.
 * @param {string} text @param {(name: string) => string | undefined} idOf
 * @returns {{ text: string, source?: Notation | 'form', id?: string }[]}
 */
export function segments(text, idOf) {
  /** @type {{ text: string, source?: Notation | 'form', id?: string }[]} */
  const out = []
  for (let at = 0; at < text.length;) {
    const length = customLength(text, at)
    if (!length) {
      const char = String.fromCodePoint(/** @type {number} */ (text.codePointAt(at)))
      const last = out[out.length - 1]
      if (last && !last.source) last.text += char; else out.push({ text: char })
      at += char.length
      continue
    }
    const token = text.slice(at, at + length), kind = /** @type {'numbered'} */ (customKind(token))
    const own = /^&X-\d+;$/.test(token)
    const id = own ? token.slice(1, -1) : idOf(token)
    out.push({ text: token, source: own ? 'form' : NOTATION[kind], ...(id ? { id } : {}) })
    at += length
  }
  return out
}
