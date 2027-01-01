// @ts-check
// Component recombination: split 2–3 Han characters into their top-level components and recombine
// those elements in new arrangements (e.g. 搖木 → 搖, 木, 扌, 䍃 → 榣 ⿰木䍃, 𢪮 ⿰扌木).

/** Arrangements whose operands stand apart, so each operand is a component a reader can name.
 * Overlaid (⿻), subtracted (㇯) and transformed (⿾⿿〾) shapes stay whole. */
const SPLIT = new Set('⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿼⿽')
const ARITY = /** @type {Record<string, number>} */ ({ '⿲': 3, '⿳': 3, '⿾': 1, '⿿': 1, '〾': 1 })
const OPERATORS = new Set('⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻⿼⿽⿾⿿〾㇯')
const TOKEN = /\{\d+\}|&[^;]+;|[⿰-⿿㇯㇯〾](?:\[[^\]]*\])?|./gsu
const HAN = /\p{Script=Han}/u
const SINGLE_STROKE = /[\u31C0-\u31EF一丨丿丶乙乚亅]/u

/** @typedef {{ text: string, from: number }} RecombineElement */

/**
 * Extract 2–3 Han characters from a query string, or null if not a recombinable query.
 * @param {string} query
 * @returns {string[] | null}
 */
export function recombinableChars(query) {
  const chars = [...(query ?? '').replace(/\s+/gu, '')]
  if (chars.length < 2 || chars.length > 3) return null
  if (!chars.every(ch => HAN.test(ch))) return null
  return chars
}

/**
 * Whether a component is a single stroke (excluded from cross-pair containment because single
 * strokes match too many unrelated characters).
 * @param {string} part
 * @returns {boolean}
 */
export const isSingleStrokePart = part => SINGLE_STROKE.test(part)

/**
 * The operands of a split-operator description in written order, or [] for atomic/overlaid shapes.
 * @param {string} notation
 * @returns {string[]}
 */
export function operandsOf(notation) {
  const tokens = notation.match(TOKEN) ?? []
  const operator = tokens[0]
  if (!operator || !SPLIT.has(operator[0])) return []
  /** @type {string[]} */
  const operands = []
  let at = 1
  const read = () => {
    const start = at
    let need = 1
    while (need > 0 && at < tokens.length) {
      const token = tokens[at++]
      const head = token[0]
      need += OPERATORS.has(head) ? (ARITY[head] ?? 2) - 1 : -1
    }
    return tokens.slice(start, at).join('')
  }
  const arity = ARITY[operator[0]] ?? 2
  for (let n = 0; n < arity; n++) operands.push(read())
  if (at !== tokens.length) return []
  return operands
}

/**
 * Whether a description is one split operator over 2 or 3 single non-operator components.
 * @param {string} notation
 * @returns {{ operator: string, operands: string[] } | null}
 */
export function wholeSplit(notation) {
  const tokens = notation.match(TOKEN) ?? []
  const operator = tokens[0]
  if (!operator || !SPLIT.has(operator[0])) return null
  const operands = operandsOf(notation)
  if (operands.length < 2 || operands.length > 3) return null
  if (!operands.every(single)) return null
  return { operator, operands }
}

/**
 * The leaf components named anywhere in a description, each once.
 * @param {string} notation
 * @returns {string[]}
 */
export const leavesOf = notation => [...new Set((notation.match(TOKEN) ?? []).filter(token => !OPERATORS.has(token[0])))]

/** @param {string} operand */
const single = operand => [...operand].length === 1 && !OPERATORS.has(operand)

/**
 * Collect each input character and the single-character top-level components its descriptions
 * split it into, recording which input character each element came from and which runs are already
 * written by the input characters.
 * @param {string[]} chars
 * @param {string[][]} notations one list of IDS strings per character
 * @returns {{ elements: RecombineElement[], written: Set<string> }}
 */
export function elementsOf(chars, notations) {
  /** @type {RecombineElement[]} */
  const elements = []
  const seen = new Set()
  const written = new Set()
  /** @param {string} text @param {number} from */
  const add = (text, from) => {
    const key = `${from}\0${text}`
    if (seen.has(key)) return
    seen.add(key)
    elements.push({ text, from })
  }
  chars.forEach((char, from) => add(char, from))
  chars.forEach((char, from) => {
    for (const notation of notations[from] ?? []) {
      const operands = operandsOf(notation)
      for (const operand of operands) if (single(operand) && operand !== char) add(operand, from)
      for (let at = 0; at + 1 < operands.length; at++) written.add(operands[at] + operands[at + 1])
      if (operands.length) written.add(operands.join(''))
    }
  })
  for (let at = 0; at + 1 < chars.length; at++) written.add(chars[at] + chars[at + 1])
  written.add(chars.join(''))
  return { elements, written }
}

/**
 * Every ordered pair of elements that mixes characters (or reverses one character's own parts),
 * and every ordered triple that mixes characters. A character is never combined with its own parts.
 * @param {RecombineElement[]} elements
 * @param {Set<string>} written
 * @param {string[]} chars
 * @param {2 | 3} [size]
 * @returns {string[][]}
 */
export function recombinations(elements, written, chars, size = 2) {
  /** @type {string[][]} */
  const out = []
  const seenTuple = new Set()
  /** @param {RecombineElement[]} picked */
  const extend = picked => {
    if (picked.length === size) {
      const joined = picked.map(element => element.text).join('')
      if (written.has(joined) || seenTuple.has(joined)) return
      if (size > 2 && new Set(picked.map(element => element.from)).size < 2) return
      seenTuple.add(joined)
      out.push(picked.map(element => element.text))
      return
    }
    for (const next of elements) {
      if (picked.includes(next)) continue
      if (picked.some(element => element.from === next.from && (chars.includes(element.text) || chars.includes(next.text)))) continue
      extend([...picked, next])
    }
  }
  extend([])
  return out
}

/**
 * Unordered pairs of elements from different input characters, for finding characters that hold
 * both within two levels of decomposition.
 * @param {RecombineElement[]} elements
 * @returns {string[][]}
 */
export function crossPairs(elements) {
  /** @type {string[][]} */
  const out = []
  const seen = new Set()
  elements.forEach((a, at) => {
    for (const b of elements.slice(at + 1)) {
      if (a.from === b.from) continue
      const key = a.text <= b.text ? `${a.text}\0${b.text}` : `${b.text}\0${a.text}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push([a.text, b.text])
    }
  })
  return out
}
