// @ts-check
import { hangulClusterAt } from '@han-compose/composer/hangul'
import { unicodeProperty } from './unicode.js'
import { emojiPrefix } from '@han-compose/composer/emoji'
import { isMark, marksOf, normalizeMarks, toneMarksAt, withMarks, withoutMarks } from './marks.js'
import { strokeChain } from './strokes.js'
import { customAt, isCustom } from './custom.js'
export * from './custom.js'
export { UNICODE_VERSION } from './unicode.js'
export * from './marks.js'
// Ideographic description sequences: reading, writing and editing them as trees.
//
// Each operator takes its own number of descriptions. A component is a graphic Unicode code
// point, a private-use character, one of the bundled allocations below, or a run of conjoining
// Hangul jamo that forms one syllable, with an optional variation selector, or a component no code
// point names in its source's spelling (`custom.js`: {53}, &CDP-8BD0;, #(-𠃌㇉)). ？ names an unknown
// part. Operators, draft slots and invisible characters cannot be components. A run of loose marks
// (`marks.js`) after the whole description annotates it: ⿰亻木ˊ, ⿰ㄅㄚˇ, ⿰氵青゛.

/**
 * @typedef {string} Component A component's text, with its variation selector, any loose marks it
 * carries, or its Hangul jamo run.
 * @typedef {{ op: string, parts: Part[], marks?: string, note?: string, ga?: string }} Node An operator with its parts, the loose marks written after them, the zi.tools modifier (`[1:]`, `[1]`), and the namespaced GA-IDS modifier (`[@ct]`, `[@c0]`, `[@c:01]`).

 * @typedef {Component | Node | null} Part A part of a tree; null is a slot still to fill.
 * @typedef {number[]} Path The part indices from the root down to a part.
 * @typedef {'component' | 'missing' | 'extra' | 'character'} Problem
 */

import { pyramidOnBase, pyramidRows } from '@han-compose/composer/pyramid-rows'

/** @type {ReadonlyArray<readonly [string, number]>} The operators, each with how many descriptions it takes, in keyboard order. */
export const OPERATORS = [
  ['⿰', 2], ['⿱', 2], ['⿲', 3], ['⿳', 3], ['⿴', 2], ['⿵', 2], ['⿶', 2], ['⿷', 2], ['⿸', 2], ['⿹', 2],
  ['⿺', 2], ['⿻', 2], ['⿼', 2], ['⿽', 2], ['⿾', 1], ['⿿', 1], ['㇯', 2], ['〾', 1],
]
const ARITY = new Map(OPERATORS)
const ENCLOSURES = new Set(['⿴', '⿵', '⿶', '⿷', '⿸', '⿹', '⿺', '⿼', '⿽'])

/**
 * The operators grouped by how many parts they take, as a palette shows them: those that change one
 * part, those that place two (side by side, enclosing, at a corner, over or out of each other) and
 * those that place three.
 * @type {ReadonlyArray<{ arity: 1 | 2 | 3, ops: readonly string[] }>}
 */
export const OPERATOR_GROUPS = [
  { arity: 1, ops: ['⿾', '⿿', '〾'] },
  { arity: 2, ops: ['⿰', '⿱', '⿴', '⿵', '⿶', '⿷', '⿼', '⿸', '⿹', '⿺', '⿽', '⿻', '㇯'] },
  { arity: 3, ops: ['⿲', '⿳'] },
]

/**
 * The longest ordinary description, in code points. The しんぞ description kept in
 * tests/long-description.test.js runs to 102.
 */
export const LONGEST = 256
/** The longest pyramid description, in code points: 64 layers take 3,818. */
export const PYRAMID_LONGEST = 8192
/** The deepest operator nest the parser reads, so a long input cannot exhaust the call stack. */
const MAX_DEPTH = 512
// Component acceptance follows Unicode categories, independently of preview font coverage.
// Unicode IDS operands: https://www.unicode.org/versions/Unicode18.0.0/core-spec/chapter-18/
// Letters, numbers, marks, punctuation and symbols extend those operands for mixed-script work.
/** The part no character names. */
export const UNKNOWN = '？'
/** A slot still to fill, as the editor writes it (U+2B1A DOTTED SQUARE). It is never a component, so a draft holding one never passes as whole. */
export const EMPTY = '⬚'
/** The marks an editor reads as a slot still to fill: ⬚, and ＋ as drafts and links written before ⬚ have it. */
export const EMPTY_MARKS = [EMPTY, '＋']

/**
 * The four letters the New Korean Orthography added to Hangul, in the initial, final and medial
 * positions proposed in OBAYASHI Muneaki, L2/19-230R (2019-06-24). Unicode 18.0.0 leaves them
 * unassigned; the editor accepts them, the drawing engine draws them from outlines that ship with it,
 * and the `IDS New Korean` font covers them in text, as it does for the Small Seal allocation.
 */
export const NEW_KOREAN = /[\u{A97D}-\u{A97F}\u{D7C7}\u{D7FC}-\u{D7FE}]/u
/** Whether `text` contains a New Korean Orthography letter. @param {string | null | undefined} text */
export const isNewKorean = text => NEW_KOREAN.test(text ?? '')

/**
 * The Shuishu characters, at the tentative allocations of the proposed block: logograms
 * U+1B300..U+1B4E5 and its 47 radicals U+1B500..U+1B52E. Unicode 18.0.0 leaves them unassigned; the
 * editor accepts them, the drawing engine draws them from outlines that ship with it, and the
 * `IDS Shuishu` font covers them in text, as it does for the Small Seal and New Korean allocations.
 */
export const SHUISHU = /[\u{1B300}-\u{1B4E5}\u{1B500}-\u{1B52E}]/u
/** Whether `text` contains a Shuishu character. @param {string | null | undefined} text */
export const isShuishu = text => SHUISHU.test(text ?? '')

/** The Jurchen characters of Unicode 18.0, U+18E00..U+19191, and its 51 radicals, U+191A0..U+191D2. */
export const JURCHEN = /[\u{18E00}-\u{19191}\u{191A0}-\u{191D2}]/u
/** A Jurchen character with one of the selectors its variant sequences use. */
export const JURCHEN_VARIANT = /^[\u{18E00}-\u{19191}][\uFE00-\uFE04]$/u
/** Whether `text` contains a Jurchen character or radical. @param {string | null | undefined} text */
export const isJurchen = text => JURCHEN.test(text ?? '')

/** @param {string | undefined} char */
export const isSelector = char => char !== undefined && /^[︀-️\u{E0100}-\u{E01EF}]$/u.test(char)

/** Whether `char` is a blank space operand: ASCII space (`U+0020`) or ideographic space (`U+3000`).
 *  @param {string | undefined | null} char */
export const isSpace = char => char === ' ' || char === '\u3000'

/** Whether `char` may stand as a component. @param {string | undefined | null} char */
export const isComponent = char => {
  const first = char && String.fromCodePoint(/** @type {number} */ (char.codePointAt(0)))
  // The bundled CHISE/Kaiyuan Small Seal allocation and the proposed New Korean Orthography and
  // Shuishu blocks are outside Unicode's assigned set and have bundled outlines.
  return Boolean(first && (unicodeProperty('graphic', first) || /^[\u{3D000}-\u{3FC3F}]$/u.test(first) || NEW_KOREAN.test(first) || SHUISHU.test(first))
    && !ARITY.has(first) && !EMPTY_MARKS.includes(first))
}

/** Whether `char` is an alphabetic/syllabic letter or decimal digit. @param {string | undefined | null} char */
export const isLetter = char => {
  const first = char && String.fromCodePoint(/** @type {number} */ (char.codePointAt(0)))
  // The New Korean letters are letters; Shuishu logograms and radicals are ideographs like Han.
  return Boolean(first && isComponent(first) && (unicodeProperty('letters', first) || NEW_KOREAN.test(first)))
}

/** How many descriptions an operator takes; 0 for anything else. @param {string | undefined} char */
export const arity = char => (char === undefined ? 0 : ARITY.get(char) ?? 0)

/** A zi.tools entry's unique separator, {曰} or {?0丗}: the abstract shape its description draws,
 * with a question mark and digit where the source variant differs, and a source letter after the
 * character. @type {RegExp} */
const SEPARATOR = /^\{(?:\?[0-9]?)?([^}]+)\}/u
/** A zi.tools entry's glyph-variant definition, (.,T) or (d), after its description. @type {RegExp} */
const DEFINITION = /(?<!#)\([0-9A-Za-z.,]+\)$/u
/** A BabelStone entry: ^, the description, $, and the sources it is for with virtual forms in
 * square brackets. IDS.TXT notes 4, 8 and 9. @type {RegExp} */
const BABELSTONE_ENTRY = /^\^([^^$]+)\$(?:\(([A-Z0-9[\]]*)\))?$/u

/**
 * The notes an entry carries around its description, none of them a part of it: zi.tools' unique
 * `separator` ({曰}, written without its braces) and `variants` ((.,T) as ['.', 'T']), BabelStone's
 * `sources` (GHT[K] as ['G', 'H', 'T'] with `virtual` ['K']).
 * @param {string | null | undefined} text
 * @returns {{ separator?: string, variants?: string[], sources?: string[], virtual?: string[] }}
 */
export function entryNotes(text) {
  const written = text ?? ''
  const framed = BABELSTONE_ENTRY.exec(written)
  if (framed) {
    const tags = framed[2] ?? ''
    const virtual = [...tags.matchAll(/\[([A-Z0-9]+)\]/g)].map(match => match[1])
    const sources = tags.replace(/\[[A-Z0-9]+\]/g, '').match(/UCS2003|[A-Z]/g) ?? []
    return { ...(sources.length ? { sources } : {}), ...(virtual.length ? { virtual } : {}) }
  }
  const body = entryBody(written)
  const separator = body.start ? written.slice(1, body.start - 1) : ''
  const after = written.slice(body.start + body.text.length)
  const variants = after.startsWith('(') ? after.slice(1, -1).split(',') : []
  return { ...(separator ? { separator } : {}), ...(variants.length ? { variants } : {}) }
}

/** Whether `note` names variants, as a glyph-variant definition does: letters, digits, dots, commas.
 * @param {string} note */
const isVariantList = note => /^[0-9A-Za-z.,]*$/u.test(note)
/** Whether `char` may name a shape in a unique separator: an ideograph, a CJK stroke or a curve,
 * as the zi.tools grammar has it. @param {string | undefined} char */
const isIdeograph = char => typeof char === 'string' && (unicodeProperty('ideographic', char) || /^[\u31C0-\u31E5◝◞◟◜ユス]$/u.test(char))

/**
 * The description a zi.tools entry carries, and where it starts in the entry. Its unique separator
 * {士} and its glyph-variant definition (.,T) note which glyph the description is for, not how it
 * is built; this package draws one glyph per description and keeps no variant data, so the
 * description is what remains. Anything else stays in the text, to be read or rejected as usual.
 * @param {string | null | undefined} text @returns {{ text: string, start: number }}
 */
export function entryBody(text) {
  let body = text ?? '', start = 0
  // BabelStone writes a description between ^ and $, its sources after it: ^⿰氵骨$(GHTJKPV).
  const framed = BABELSTONE_ENTRY.exec(body)
  if (framed) return { text: framed[1], start: 1 }
  if (body.startsWith('{')) {
    const separator = SEPARATOR.exec(body)
    const name = separator ? [...separator[1]] : []
    const rest = separator ? body.slice(separator[0].length) : ''
    // {?0丗} names a character, with its variant and source after it; nothing else follows a brace.
    // The name is an ideograph: {22} counts the strokes of a part in other IDS tables, and a letter
    // or digit names no shape. A separator alone names nothing to read.
    if (separator && rest && isIdeograph(name[0]) && isVariantList(name.slice(1).join(''))) {
      start = separator[0].length
      body = rest
    }
  }
  if (body.endsWith(')')) {
    const definition = DEFINITION.exec(body)
    const prefix = definition ? body.slice(0, -definition[0].length) : ''
    const chars = [...prefix]
    // Only a complete description takes a definition: (d) after ⿲ is its third component, not a note.
    // A stroke chain is a description of its own: #(H)(.) is 一 in its default form.
    if (definition && prefix && (arity(chars[0]) > 0 || (chars[0] === '#' && chars[1] === '(')) && /** @type {Reading[]} */ (['custom', 'literal', 'variant']).some(mode => endOf(chars, 0, mode) === chars.length)) body = prefix
  }
  return { text: body, start }
}

/** The description a zi.tools entry carries, without its notes; see `entryBody`.
 * @param {string | null | undefined} text @returns {string} */
export const entryDescription = text => entryBody(text).text

/** Whether `text` starts with an operator, where a zi.tools entry starts after its separator.
 * @param {string | null | undefined} text */
export const isSequence = text => arity([...(entryDescription(text))][0]) > 0

/** The operators that take a modifier after them: an overlay's crossing matrix, an enclosure's index
 * and a subtraction's index, as zi.tools writes them, and a turn's angle. */
const MODIFIABLE = new Set(['⿻', '⿴', '⿵', '⿶', '⿷', '⿼', '㇯', '⿿'])
/** Whether `op` takes a modifier. @param {string} op */
export const takesModifier = op => MODIFIABLE.has(op)

/** The characters a zi.tools modifier holds between its brackets: a crossing matrix or an index. */
const MODIFIER = /^[0-9:,._xabcdlr|-]+$/u
/** The angle after ⿿ in whole degrees, at most a full turn: `⿿[90]足`. V1.0.1 of the proposal writes
 * `[45d]` where V1.0.2 has `[±45]`. Source: 鹏鹏喵, 对于⿿这一IDS的补充, 2024-07-02, slides 2 to 5. */
const ANGLE = /^[-±]?(?:360|3[0-5][0-9]|[12]?[0-9]{1,2})d?$/u
/** Whether `text` may stand in brackets after `op`. @param {string} op @param {string} text */
export const isModifier = (op, text) => (op === '⿿' ? ANGLE : MODIFIER).test(text)

/** A single GA-IDS flag inside `[@...]`: closed-world contact aliases (`c`, `c0`, `ct`, `cb`, `cl`,
 * `cr`), stroke-level contact vectors (`c:01`, `c:?1`), stroke-pair indices (`c:0-1`), ternary
 * inter-child boundaries separated by `/` (`c:1/0`, `c:1/?`, `c:01/0`), or extensible `key=value` flags. */
const GA_CONTACT_SEG = '(?:[01?]+|\\d+-\\d+)'
const GA_FLAG = new RegExp(`^(?:c(?:0|t|b|l|r|:${GA_CONTACT_SEG}(?:\\/${GA_CONTACT_SEG})?)?|[a-z][a-z0-9_-]*=[a-z0-9._-]+)$`, 'u')

/** Whether `flag` is a valid GA-IDS flag inside `[@...]`. @param {string} flag */
export const isGaFlag = flag => GA_FLAG.test(flag)

/** Whether `text` is a valid namespaced GA-IDS modifier body (`@Flag(,Flag)*`). @param {string} text */
export function isGaModifier(text) {
  if (!text.startsWith('@') || text.length < 2 || text.length > 64) return false
  return text.slice(1).split(',').every(isGaFlag)
}

/**
 * The namespaced GA-IDS modifier at `chars[at]`, `[@...]`, returning its inner `@...` string or ''
 * where none starts there. Valid after any IDC (and after an optional zi.tools `BaiModifier`).
 * @param {string[]} chars @param {number} at @returns {string}
 */
export function gaModifierAt(chars, at) {
  if (chars[at] !== '[' || chars[at + 1] !== '@') return ''
  const end = chars.indexOf(']', at + 2)
  if (end < 0 || end - at > 65) return ''
  const text = chars.slice(at + 1, end).join('')
  return isGaModifier(text) ? text : ''
}

/** How many UTF-16 units the GA-IDS modifier at `text[at]` takes, 0 where none starts there.
 * @param {string} text @param {number} at @returns {number} */
export function gaModifierLength(text, at) {
  if (text[at] !== '[' || text[at + 1] !== '@') return 0
  const end = text.indexOf(']', at + 2)
  if (end < 0 || end - at > 65) return 0
  return isGaModifier(text.slice(at + 1, end)) ? end - at + 1 : 0
}

/** Whether `text` ends in a modifier still being typed, from the bracket after its operator up to its
 * closing one: ⿿[, ⿿[4, ⿿[45, ⿵[@, ⿵[@ct. @param {string} text */
export function unfinishedModifier(text) {
  const at = text.lastIndexOf('[')
  if (at <= 0) return false
  const tail = text.slice(at + 1)
  if (tail.startsWith('@') && !tail.includes(']') && /^@[a-z0-9:,?/=._-]*$/u.test(tail)) {
    const before = text.slice(0, at)
    const prev = [...before].at(-1)
    if (prev && arity(prev) > 0) return true
    if (prev === ']') {
      const open = before.lastIndexOf('[')
      const opBefore = open > 0 ? [...before.slice(0, open)].at(-1) : undefined
      if (opBefore && takesModifier(opBefore) && isModifier(opBefore, before.slice(open + 1, -1))) return true
    }
  }
  return takesModifier(text[at - 1]) && /^[±0-9:,._xabcdlr|-]*$/u.test(tail)
}
/** Whether `text` reads once a modifier still open in it is left out: ⿿[4木 while ⿿[45]木 is typed,
 * or ⿵[@c冂古 while ⿵[@ct]冂古 is typed. @param {string} text */
export function awaitsModifier(text) {
  for (let at = text.indexOf('['); at >= 0; at = text.indexOf('[', at + 1)) {
    const after = text.slice(at + 1)
    if (after.startsWith('@')) {
      const run = /^@[a-z0-9:,?/=._-]*/u.exec(after)?.[0].length ?? 0
      if (at > 0 && text[at + 1 + run] !== ']'
        && !parse(text.slice(0, at) + text.slice(at + 1 + run), { open: true }).problem) return true
    }
    const run = /^[±0-9:,._xabcdlr|-]*/u.exec(after)?.[0].length ?? 0
    if (at > 0 && takesModifier(text[at - 1]) && text[at + 1 + run] !== ']'
      && !parse(text.slice(0, at) + text.slice(at + 1 + run), { open: true }).problem) return true
  }
  return false
}
/** How far ⿿ with the modifier `note` turns its part, in degrees clockwise from 0 to 359, as the
 * proposal's slides draw it; a half turn without a modifier. @param {string | undefined} note */
export function turnAngle(note) {
  if (!note) return 180
  return ((Number(note.replace(/[±d]/gu, '')) % 360) + 360) % 360
}
/** The modifier a node keeps where others are left out: an angle says which shape is drawn, so ⿿[90]足
 * is never read as ⿿足. @param {{ op: string, note?: string }} node @returns {{ note?: string }} */
export const keptTurn = ({ op, note }) => op === '⿿' && note && turnAngle(note) !== 180 ? { note } : {}
/** A node's operator with the angle it keeps, one token: ⿿[90]. @param {{ op: string, note?: string }} node */
export const operatorToken = node => { const { note } = keptTurn(node); return note ? `${node.op}[${note}]` : node.op }
/** How many parts a token's operator takes, its angle passed over: ⿿[90] takes one. @param {string} token */
export const tokenArity = token => arity(token) || (token.startsWith('⿿[') ? 1 : 0)
/** The operator a token names, any spelling of an angle as one: ⿿[-90] is ⿿[270].
 * @param {string} token @returns {string} */
export function sameOperator(token) {
  if (!token.startsWith('⿿[')) return token
  const angle = turnAngle(token.slice(2, -1))
  return angle === 180 ? '⿿' : `⿿[${angle}]`
}

/**
 * The modifier after an operator at `chars[at]`, `[...]`, or '' where none starts there. The
 * brackets stand after the operator and before its parts: ⿻[1:]丨日, ⿴[1]囗人, ㇯[2]王一.
 * @param {string[]} chars @param {number} at @returns {string} */
export function modifierAt(chars, at) {
  if (chars[at] !== '[') return ''
  const end = chars.indexOf(']', at + 1)
  if (end < 0 || end - at > 65) return ''
  const text = chars.slice(at + 1, end).join('')
  return isModifier(chars[at - 1], text) ? text : ''
}

/** How many UTF-16 units the modifier at `text[at]` takes, 0 where none starts there.
 * @param {string} text @param {number} at @returns {number} */
export function modifierLength(text, at) {
  if (text[at] !== '[') return 0
  const end = text.indexOf(']', at + 1)
  if (end < 0 || end - at > 65) return 0
  return isModifier(text[at - 1], text.slice(at + 1, end)) ? end - at + 1 : 0
}

/**
 * A description as a tree. Answers `{ tree }`, or `{ problem }` naming what is wrong: `component`
 * (a part no description may name), `missing` (an operator short of descriptions), `extra` (more
 * than its operators take) or `character` (empty, too long, a space or control character, or no
 * operator first).
 *
 * With `open`, as an editor reads a draft, a slot still to fill is `null`: ⬚ (or ＋, as older drafts
 * write it) and every part an
 * operator is still missing at the end read as one, an empty text is the empty tree, and a lone
 * component stands as a tree of its own (⿰亻 is ⿰亻 and an empty slot, ⿰⬚木 an empty slot and 木).
 * ？ stays the component it is. A whole text longer than `LONGEST` reads only when it is a pyramid
 * of two or more rows, or such a pyramid on a base, up to `PYRAMID_LONGEST` code points; a draft may
 * be that long.
 *
 * A zi.tools entry reads as its description: the unique separator before it and the glyph-variant
 * definition after it are left out (see `entryDescription`).
 *
 * @param {string | null | undefined} text
 * @param {{ open?: boolean }} [options]
 * @returns {{ tree: Part, problem?: undefined } | { problem: Problem, tree?: undefined }}
 */
export function parse(text, { open = false } = {}) {
  const read = readTree(text, open, 'custom')
  if (!readings(text).length) return read
  // The custom reading stands where it gives a whole description; a draft follows the reading the
  // whole text takes, so ⿲{1} is {, 1 and } while typed as well.
  if (!read.problem && (!open || !readTree(text, false, 'custom').problem)) return read
  const mode = readingOf(text)
  if (mode === 'custom') return read
  const other = readTree(text, open, mode)
  return other.problem ? read : other
}
/**
 * How a text is read. `custom`: a component no code point names is one part. `literal`: braces, &
 * and # are graphic characters of their own (⿳{1} as {, 1 and }). `variant`: letters, digits and
 * dots after a component are its zi.tools variant identifier (⿰令H刂, ⿱一.亅).
 * @typedef {'custom' | 'literal' | 'variant'} Reading
 */

/** The other readings `text` may take when the first fails, in the order they are tried.
 * @param {string | null | undefined} text @returns {Reading[]} */
const readings = text => [.../** @type {Reading[]} */ (/[{&#(]/.test(text ?? '') ? ['literal'] : []),
  // Only a description takes the variant reading: 木A alone is two components, not 木 in form A.
  .../** @type {Reading[]} */ (VARIANT_AFTER.test(text ?? '') && isSequence(text) ? ['variant'] : [])]

/**
 * The reading `text` takes: the first that gives a whole description, else the first that gives a
 * draft, else `custom`. A draft so reads as the whole text does.
 * @param {string | null | undefined} text @returns {Reading}
 */
export function readingOf(text) {
  const modes = /** @type {Reading[]} */ (['custom', ...readings(text)])
  for (const open of [false, true]) for (const mode of modes) if (!readTree(text, open, mode).problem) return mode
  return 'custom'
}

/** A zi.tools variant identifier: a source letter, a UCV position, stroke-style letters, dots. */
const VARIANT = /^[.0-9A-Za-z]+/u
/** A variant identifier where one may stand: after an ideograph, a custom component or a chain. */
const VARIANT_AFTER = /[\p{Ideographic}\p{Radical}\u31C0-\u31E5})\uFE00-\uFE0F\u{E0100}-\u{E01EF}リ〢〣コユス◝◞◟◜;][.0-9A-Za-z]/u
/** The variant identifier at `chars[at]`, or ''. @param {string[]} chars @param {number} at */
const variantAt = (chars, at) => VARIANT.exec(chars.slice(at, at + 16).join(''))?.[0] ?? ''
/** Whether a component may carry a variant identifier: an ideograph, a stroke or shape zi.tools
 * uses, or a custom component. @param {string} part */
const takesVariant = part => isCustom(part) || isIdeograph([...part][0]) || /^[\p{Radical}\u31E4\u31E5リ〢〣コ]/u.test(part)

/**
 * A component and the zi.tools variant identifier written after it: 令 and H for 令H, 一 and . for
 * 一., the component and '' where it has none. A Latin letter or digit is a component of its own.
 * @param {string} part @returns {{ base: string, variant: string }}
 */
export function variantOf(part) {
  const found = /^(.*[^.0-9A-Za-z])([.0-9A-Za-z]+)$/su.exec(part)
  return found && takesVariant(found[1]) ? { base: found[1], variant: found[2] } : { base: part, variant: '' }
}

/** `tree` with no GA-IDS `[@…]` modifiers on any operator. @param {Part} tree @returns {Part} */
export const withoutGaModifiers = tree => isNode(tree)
  ? { op: tree.op, parts: tree.parts.map(withoutGaModifiers), ...(tree.marks ? { marks: tree.marks } : {}), ...(tree.note ? { note: tree.note } : {}) }
  : tree

/** `tree` with no variant identifier on any component. @param {Part} tree @returns {Part} */
export const withoutVariants = tree => isNode(tree) ? { ...tree, parts: tree.parts.map(withoutVariants) }
  : tree === null ? null : variantOf(tree).base

/**
 * What a variant identifier says, as the 白式 IDS grammar sorts them (§4.3): `default` for `.`,
 * `source` for a source letter, `ucv` for a form of an IRG UCV entry (q008a2 is form 2 of #8a),
 * `analogy` for a form made by analogy with UCV entries (qq053194), else `style` (stroke style and
 * position letters, one per part).
 * @param {string} id
 * @returns {{ kind: 'default' } | { kind: 'source', source: string } | { kind: 'ucv', sign: string, entry: string, form: number, other: string }
 *   | { kind: 'analogy', entries: string[] } | { kind: 'style' } | null}
 */
export function variantIdentifier(id) {
  if (!/^[.0-9A-Za-z]+$/.test(id)) return null
  if (id === '.') return { kind: 'default' }
  if (/^[BGHJKMPSTUVQ]$/.test(id)) return { kind: 'source', source: id }
  /** @param {string} number */
  const entry = number => number.replace(/^0+(?=\d)/, '')
  const analogy = /^qq((?:\d{3}[a-z]?)+)$/.exec(id)
  if (analogy) return { kind: 'analogy', entries: (analogy[1].match(/\d{3}[a-z]?/g) ?? []).map(entry) }
  const ucv = /^([qpxy])(\d{3}[a-z]?)([1-9]|\d{2})([xy]?)$/.exec(id)
  if (ucv) return { kind: 'ucv', sign: ucv[1], entry: entry(ucv[2]), form: Number(ucv[3]), other: ucv[4] }
  return { kind: 'style' }
}

/**
 * @param {string | null | undefined} text @param {boolean} open @param {Reading} mode
 * @returns {{ tree: Part, problem?: undefined } | { problem: Problem, tree?: undefined }}
 */
function readTree(text, open, mode) {
  const customs = mode !== 'literal'
  const body = entryDescription(text)
  const chars = [...body]
  if (open && !chars.length) return { tree: null }
  const long = chars.length > LONGEST
  if (!chars.length || chars.length > PYRAMID_LONGEST || (!open && !isSequence(text))) return { problem: 'character' }
  let at = 0, depth = 0
  /** @returns {Part} */
  const read = () => {
    if (depth++ >= MAX_DEPTH) throw 'character'
    try {
      const emoji = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*])/u.test(chars[at] ?? '') ? emojiPrefix(chars.slice(at).join('')) : ''
      const char = emoji || chars[at]
      at += emoji ? [...emoji].length : 1
      if (char === undefined) { if (open) return null; throw 'missing' }
      // A tone mark names the tone of the syllable it follows, not of the whole description.
      const tones = () => { const end = toneMarksAt(chars, at); const marks = chars.slice(at, end).join(''); at = end; return marks }
      // In the variant reading, the identifier after a component goes with it.
      const variant = (/** @type {string} */ part) => {
        const id = mode === 'variant' && takesVariant(part) ? variantAt(chars, at) : ''
        at += id.length
        return part + id
      }
      // A stroke chain that names a character stands for that character.
      if (char === '#' && !emoji) {
        const chain = strokeChain(chars, at - 1)
        if (chain) {
          at = chain.end
          return variant((isSelector(chars[at]) ? chain.char + chars[at++] : chain.char) + tones())
        }
      }
      // A component no code point names is one part, written as its source writes it.
      const custom = emoji || !customs ? null : customAt(chars, at - 1)
      if (custom) { at = custom.end; return variant(custom.text) }
      const n = arity(char)
      if (!n) {
        if (open && EMPTY_MARKS.includes(char)) return null
        if (isSpace(char)) return char
        // An emoji sequence may hold zero-width joiners; other invisible characters are not components.
        if (!emoji && /[\p{Cc}\p{Cf}\p{Z}]/u.test(char)) throw 'character'
        if (!isComponent(char)) throw 'component'
        const cluster = hangulClusterAt(chars, at - 1)
        if (cluster) { at = cluster.end; return cluster.text + tones() }
        const part = (!emoji && isSelector(chars[at]) ? char + chars[at++] : char) + tones()
        return emoji ? part : variant(part)
      }
      const note = takesModifier(char) ? modifierAt(chars, at) : ''
      if (note) at += [...note].length + 2
      const ga = gaModifierAt(chars, at)
      if (ga) at += [...ga].length + 2
      const parts = Array.from({ length: n }, read)
      return { op: char, parts, ...(note ? { note } : {}), ...(ga ? { ga } : {}) }
    } finally { depth-- }

  }
  try {
    let tree = read()
    // Loose marks trail the whole description; where a mark fills an operand, it is that operand.
    if (at < chars.length && isMark(chars[at])) {
      let marks = ''
      while (at < chars.length && isMark(chars[at])) marks += chars[at++]
      tree = withMarks(tree, marks)
    }
    // A whole description may run past the ordinary length only as a pyramid, its cells any part;
    // a draft may be long.
    if (!open && long && !pyramidRows(tree, { minLayers: 2 }) && !pyramidOnBase(tree)) return { problem: 'character' }
    return at < chars.length ? { problem: 'extra' } : { tree }
  } catch (problem) { return { problem: /** @type {Problem} */ (problem) } }
}

/** Whether `text` is one well-formed description. @param {string | null | undefined} text */
export const isDescription = text => isSequence(text) && !parse(text).problem

/**
 * What is wrong with `text` as a whole description, or null when nothing is.
 * @param {string | null | undefined} text
 * @returns {Problem | null}
 */
export const problemOf = text => parse(text).problem ?? null

/**
 * Where the description starting at `chars[at]` ends, or -1 when none well-formed starts there. A
 * text may run on past it (⿰亻哥 in ⿰亻哥と).
 * @param {string[]} chars
 * @param {number} [at]
 * @returns {number}
 */
export function descriptionEnd(chars, at = 0) {
  const end = endOf(chars, at, 'custom')
  return end < 0 ? endOf(chars, at, 'literal') : end
}

/** @param {string[]} chars @param {number} at @param {Reading} mode @returns {number} */
function endOf(chars, at, mode) {
  const customs = mode !== 'literal'
  const char = chars[at]
  if (char === undefined) return -1
  const chain = strokeChain(chars, at)
  /** The end of a component that ends at `end`, its variant identifier included. @param {number} end @param {string} part */
  const varied = (end, part) => mode === 'variant' && takesVariant(part) ? end + variantAt(chars, end).length : end
  // A stroke chain stands for the character it names, and takes a variation selector like one.
  if (chain) return varied(toneMarksAt(chars, isSelector(chars[chain.end]) ? chain.end + 1 : chain.end), chain.char)
  const custom = customs ? customAt(chars, at) : null
  if (custom) return varied(custom.end, custom.text)
  const n = arity(char)
  if (!n) {
    if (isSpace(char)) return at + 1
    if (!isComponent(char)) return -1
    const emoji = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*])/u.test(char) ? emojiPrefix(chars.slice(at).join('')) : ''
    if (emoji) return toneMarksAt(chars, at + [...emoji].length)
    const cluster = hangulClusterAt(chars, at)
    if (cluster) return toneMarksAt(chars, cluster.end)
    return varied(toneMarksAt(chars, isSelector(chars[at + 1]) ? at + 2 : at + 1), char)
  }
  let end = at + 1
  const note = takesModifier(char) ? modifierAt(chars, end) : ''
  if (note) end += [...note].length + 2
  const ga = gaModifierAt(chars, end)
  if (ga) end += [...ga].length + 2
  for (let k = 0; k < n && end >= 0; k++) end = endOf(chars, end, mode)
  return end
}

/** Whether `part` is a node. @param {Part | undefined} part @returns {part is Node} */
export const isNode = part => part !== null && typeof part === 'object'

/** Whether two parts have the same operators and components, ignoring extra fields.
 * @param {Part} a @param {Part} b @returns {boolean} */
export const sameTree = (a, b) => a === b || isNode(a) && isNode(b) && a.op === b.op
  && a.parts.length === b.parts.length && a.parts.every((part, i) => sameTree(part, b.parts[i]))

/** A tree written back as a description, an empty slot as ⬚, loose marks after their part. @param {Part} tree @returns {string} */
export const write = tree => tree === null ? EMPTY
  : isNode(tree)
    ? tree.op
      + (tree.note && isModifier(tree.op, tree.note) ? `[${tree.note}]` : '')
      + (tree.ga && isGaModifier(tree.ga) ? `[${tree.ga}]` : '')
      + tree.parts.map(write).join('') + (tree.marks ?? '')
    : tree

/**
 * A tree written as the field holds it: the operands a node still misses at the end of the text stay
 * out, and the field draws them as ◌ slots. A missing operand with a part after it is ⬚, or that part
 * would read as belonging to the operator before it.
 * @param {Part} tree @returns {string}
 */
export function writeDraft(tree) {
  /** @param {Part} part @param {boolean} atEnd @returns {string} */
  const step = (part, atEnd) => {
    if (part === null) return EMPTY
    if (!isNode(part)) return part
    // A node's loose marks follow its last operand: with the slots left out, a mark would be read as
    // that operand. A marked node keeps its slots and its last child is not at the end of the text.
    const tail = atEnd && !part.marks
    let end = part.parts.length
    if (tail) while (end && part.parts[end - 1] === null) end--
    const parts = part.parts.slice(0, end).map((kid, i) => step(kid, tail && i === end - 1))
    return part.op
      + (part.note && isModifier(part.op, part.note) ? `[${part.note}]` : '')
      + (part.ga && isGaModifier(part.ga) ? `[${part.ga}]` : '')
      + parts.join('') + (part.marks ?? '')
  }
  const text = step(tree, true), whole = write(tree)
  // A variant identifier that ends a shortened text would read as the part of the slot left out
  // (⿰𢎘z as ⿰, 𢎘 and z), so such a text keeps its slots.
  const cut = text !== whole && leaves(tree).some(leaf => leaf.char !== null && variantOf(leaf.char).variant !== '' && text.endsWith(leaf.char))
  return cut ? whole : text
}


/**
 * Every component of a tree with its path, in reading order; an empty slot has the `char` null.
 * @param {Part} tree
 * @param {Path} [path]
 * @returns {{ path: Path, char: Component | null }[]}
 */
export function leaves(tree, path = []) {
  return isNode(tree) ? tree.parts.flatMap((part, i) => leaves(part, [...path, i])) : [{ path, char: tree }]
}

/**
 * The path of every part of a tree, nodes and slots, the root first, in reading order: the order
 * Tab steps through them.
 * @param {Part} tree
 * @param {Path} [path]
 * @returns {Path[]}
 */
export function paths(tree, path = []) {
  return [path, ...(isNode(tree) ? tree.parts.flatMap((part, i) => paths(part, [...path, i])) : [])]
}

/** The custom components a tree names ({53}, &CDP-8BD0;, #(-𠃌㇉)), in reading order.
 * @param {Part} tree @returns {string[]} */
export const customsOf = tree => leaves(tree).flatMap(leaf => leaf.char !== null && isCustom(leaf.char) ? [leaf.char] : [])

/** Whether `text` is a description every component of which is a character.
 * @param {string | null | undefined} text */
export const isEncodedDescription = text => { const read = parse(text); return !read.problem && !customsOf(read.tree).length }

/** Whether two paths name the same part. @param {Path | null | undefined} a @param {Path | null | undefined} b */
export const samePath = (a, b) => Boolean(a && b) && a?.length === b?.length && (a ?? []).every((x, i) => x === b?.[i])

/**
 * The part at `path`, undefined where the tree has none.
 * @param {Part} tree
 * @param {Path} path
 * @returns {Part | undefined}
 */
export const partAt = (tree, path) => path.reduce(
  /** @param {Part | undefined} node */ (node, i) => isNode(node) ? node.parts[i] : undefined, /** @type {Part | undefined} */ (tree))

/**
 * The first empty slot after `from` in reading order, coming round to the start; the first of all
 * without `from`. Null when every slot is filled.
 * @param {Part} tree
 * @param {Path | null} [from]
 * @returns {Path | null}
 */
export function nextEmpty(tree, from = null) {
  const all = paths(tree), at = from ? all.findIndex(path => samePath(path, from)) : -1
  for (let k = 1; k <= all.length; k++) {
    const path = all[(at + k) % all.length]
    if (partAt(tree, path) === null) return path
  }
  return null
}

/**
 * `tree` with the part at `path` replaced by `part`.
 * @param {Part} tree
 * @param {Path} path
 * @param {Part} part
 * @returns {Part}
 */
export function replaceAt(tree, path, part) {
  if (!path.length) return part
  if (!isNode(tree)) return tree
  const [head, ...rest] = path
  return { ...tree, parts: tree.parts.map((p, i) => i === head ? replaceAt(p, rest, part) : p) }
}

/** Move a part within its parent, retaining the order of the other siblings.
 * Paths must name two distinct children of the same node.
 * @param {Part} tree @param {Path} from @param {Path} to @returns {Part} */
export function reorderSiblings(tree, from, to) {
  if (!from.length || from.length !== to.length || from.at(-1) === to.at(-1) || from.slice(0, -1).some((n, i) => n !== to[i])) return tree
  const parentPath = from.slice(0, -1), parent = partAt(tree, parentPath)
  const start = from[from.length - 1], end = to[to.length - 1]
  if (!isNode(parent) || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < 0 || start >= parent.parts.length || end >= parent.parts.length) return tree
  const parts = [...parent.parts]
  parts.splice(end, 0, parts.splice(start, 1)[0])
  const next = replaceAt(tree, parentPath, { ...parent, parts })
  return write(next) === write(tree) ? tree : next
}

/** Whether `path` names the part at `of` or one below it. @param {Path} path @param {Path} of */
const within = (path, of) => path.length >= of.length && of.every((n, i) => path[i] === n)

/**
 * `tree` with the parts at `from` and `to` exchanged. Both must exist and neither may lie inside the
 * other; an empty slot takes the place of a part and leaves its own slot behind.
 * @param {Part} tree @param {Path} from @param {Path} to @returns {Part} */
export function swapParts(tree, from, to) {
  if (!from.length || !to.length || within(from, to) || within(to, from)) return tree
  const a = partAt(tree, from), b = partAt(tree, to)
  if (a === undefined || b === undefined) return tree
  const next = replaceAt(replaceAt(tree, from, b), to, a)
  return write(next) === write(tree) ? tree : next
}

/**
 * `part` under `op`: the part first and an empty slot for every other part the operator takes, so a
 * component can be split in place (⿰ round 失 gives ⿰失⬚).
 * @param {string} op
 * @param {Part} part
 * @returns {Node}
 */
export const wrap = (op, part) => ({ op, parts: [part, ...Array(Math.max(arity(op) - 1, 0)).fill(null)] })

/** `tree` with the part at `path` emptied. @param {Part} tree @param {Path} path */
export const clear = (tree, path) => replaceAt(tree, path, null)

/**
 * `tree` with the node at `path` taken away, one level: its first part that is not empty stands in
 * its place (⿰⬚木 gives 木), or an empty slot where all are. A component is left as it is.
 * @param {Part} tree
 * @param {Path} path
 * @returns {Part}
 */
export function unwrap(tree, path) {
  const node = partAt(tree, path)
  if (!isNode(node)) return tree
  const kept = node.parts.find(part => part !== null) ?? null
  return normalizeMarks(replaceAt(tree, path, withMarks(kept, node.marks ?? '')))
}

const LINEAR_BINARY = new Set(['⿰', '⿱'])

/**
 * When swapping a nested 2-way linear chain (⿱⿱ABC, ⿱A⿱BC, ⿰⿰ABC, ⿰A⿰BC) to a 3-way
 * operator (⿲, ⿳), flatten the nested same-operator child so its three parts fill the three slots
 * directly instead of leaving a trailing empty slot.
 * @param {Node} node
 * @param {number} n
 * @returns {Part[] | null}
 */
function flattenLinearTriple(node, n) {
  if (n !== 3 || !LINEAR_BINARY.has(node.op) || node.parts.length !== 2) return null
  const [first, second] = node.parts
  const same = /** @param {Part} part */ part => isNode(part) && part.op === node.op && !part.marks && !part.note && !part.ga && part.parts.length === 2
  const left = same(first), right = same(second)
  if (left === right) return null
  return left ? [/** @type {Node} */ (first).parts[0], /** @type {Node} */ (first).parts[1], second]
    : [first, /** @type {Node} */ (second).parts[0], /** @type {Node} */ (second).parts[1]]
}

/**
 * `tree` with the node at `path` under the operator `op` instead, its parts kept in order. Answers
 * `{ tree }`, or `{ problem: 'drop' }` when `op` takes fewer parts and one it would drop is filled.
 * With `drop`, the filled parts move to the front and the ones past `op`'s count are dropped
 * (⿲亻⬚木 as ⿰ is ⿰亻木, ⿲亻木口 as ⿰ is ⿰亻木). A nested same-axis binary chain swapped to a
 * ternary operator flattens into its three parts (⿱⿱木人口 as ⿳ is ⿳木人口). Other parts it
 * takes beyond the old ones are empty slots (⿰亻木 as ⿲ is ⿲亻木⬚).
 * @param {Part} tree
 * @param {Path} path
 * @param {string} op
 * @param {{ drop?: boolean }} [how]
 * @returns {{ tree: Part, problem?: undefined } | { problem: 'drop', tree?: undefined }}
 */
export function swapOp(tree, path, op, { drop = false } = {}) {
  const node = partAt(tree, path), n = arity(op)
  if (!isNode(node) || !n) return { tree }
  const flattened = flattenLinearTriple(node, n)
  if (flattened) {
    return { tree: normalizeMarks(replaceAt(tree, path, { op, parts: flattened, ...(node.marks ? { marks: node.marks } : {}) })) }
  }
  const surplus = node.parts.slice(n).some(part => part !== null)
  if (surplus && !drop) return { problem: 'drop' }
  const kept = surplus ? node.parts.filter(part => part !== null) : node.parts
  const parts = Array.from({ length: n }, (_, i) => kept[i] ?? null)
  // A modifier belongs to its operator: the same operator chosen again keeps it.
  return { tree: normalizeMarks(replaceAt(tree, path, {
    op,
    parts,
    ...(node.marks ? { marks: node.marks } : {}),
    ...(op === node.op && node.note ? { note: node.note } : {}),
    ...(op === node.op && node.ga ? { ga: node.ga } : {}),
  })) }
}

/**
 * Where an operator goes in a draft, and what the tree becomes. On a node it swaps the operator; on
 * a slot or a component it splits it, the old part first. With no target, an enclosing operator puts
 * the whole tree inside an empty frame; other operators put it first. Answers the new tree and the
 * part to choose next, or `{ problem: 'drop' }`; `drop` lets a swap drop parts, as `swapOp` does.
 * @param {Part} tree
 * @param {Path | null} at
 * @param {string} op
 * @param {{ drop?: boolean }} [how]
 * @returns {{ tree: Part, chosen: Path, problem?: undefined } | { problem: 'drop', tree?: undefined, chosen?: undefined }}
 */
export function applyOperator(tree, at, op, how) {
  if (!at) {
    // Loose marks annotate the description; a new operator around it takes them with the whole.
    const marks = marksOf(tree), base = withoutMarks(tree)
    if (base !== null && ENCLOSURES.has(op)) return { tree: normalizeMarks(withMarks({ op, parts: [null, base] }, marks)), chosen: [0] }
    return { tree: normalizeMarks(withMarks(wrap(op, base), marks)), chosen: arity(op) > 1 ? [1] : [] }
  }
  const part = partAt(tree, at)
  if (isNode(part)) {
    const swapped = swapOp(tree, at, op, how)
    return swapped.problem ? swapped : { tree: swapped.tree, chosen: at }
  }
  // The old part stays first; the slot to fill next is the new one beside it, or the operator's only
  // one when the slot was empty.
  const chosen = part === null ? [...at, 0] : arity(op) === 1 ? at : [...at, 1]
  return { tree: normalizeMarks(replaceAt(tree, at, wrap(op, part ?? null))), chosen }
}

/**
 * `part` put at `at`, and the slot to choose next: the next empty one, else `at` again.
 * @param {Part} tree
 * @param {Path} at
 * @param {Part} part
 * @returns {{ tree: Part, chosen: Path }}
 */
export function place(tree, at, part) {
  const next = normalizeMarks(replaceAt(tree, at, part))
  return { tree: next, chosen: nextEmpty(next, at) ?? at }
}

/**
 * `text` split at its loose marks: the description without them and the marks it ends with. A text
 * that is not one description, or has none, answers itself and ''. Where a mark fills an operand
 * (⿰ㄅˊ with ⿰ short of one) it stays a component, as it reads. A Hangul tone mark stays with the
 * syllable it follows, so it splits off only where that syllable stands alone.
 * @param {string | null | undefined} text
 * @returns {{ base: string, marks: string }}
 */
export function splitDescription(text) {
  // Most descriptions end on a component: without a mark at the end there is nothing to read.
  const chars = [...(text ?? '')]
  if (!isMark(chars[chars.length - 1])) return { base: text ?? '', marks: '' }
  const read = parse(text, { open: true })
  if (read.problem) return { base: text ?? '', marks: '' }
  // A slot alone holds no marks of its own, so they stay beside it.
  if (read.tree === null) return { base: chars[0], marks: chars.slice(1).join('') }
  const marks = marksOf(read.tree)
  return marks ? { base: write(withoutMarks(read.tree)), marks } : { base: text ?? '', marks: '' }
}
