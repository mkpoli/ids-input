// @ts-check
// Stroke counts and five-stroke writing orders (h 横, s 豎, p 撇, n 點, z 折) for unencoded forms,
// derived from recorded palette counts, IDS expressions, zi.tools stroke chains, and host
// subtractions (`㇯`).
import { isNode, parse } from '../../src/core/ids.js'
import { strokesFrom } from '../../src/core/stroke-order.js'

/** Single-count chips run 1..(STROKE_TAIL - 1); STROKE_TAIL and above share one chip. */
export const STROKE_TAIL = 19

/** Single-stroke characters whose five-stroke class is not turning (`z`). */
const STROKE_LETTER = /** @type {Record<string, string>} */ ({
  '一': 'h', '㇐': 'h', '㇀': 'h',
  '丨': 's', '㇑': 's', '亅': 's', '㇚': 's',
  '丿': 'p', '㇒': 'p', '㇓': 'p',
  '丶': 'n', '㇔': 'n', '乀': 'n', '㇏': 'n', '㇝': 'n', '㇃': 'n',
})

/** Non-U+31C0..U+31EF characters used as single turning strokes in zi.tools chains. */
const TURNING_STROKES = '乙乚乛𠃊𠃋𠃌𠃍𠃑𠄌𠄎⺄乁'

/** First-stroke class name (as recorded in `han-parts` / `ids-parts`) to five-stroke letter. */
const FIRST_CLASS_LETTER = /** @type {Record<string, string>} */ ({
  '横': 'h', '豎': 's', '撇': 'p', '點': 'n', '折': 'z',
})

/** One stroke written in letters inside a zi.tools chain, matching `src/core/chain-shape.js`. */
const CHAIN_UNIT = /^(?:[SP]Hwg?|[HSPN]g?|[DTJZ]|Wg|Q[abcd])/

/** Whether a string is a single Private Use Area code point (e.g. BabelStone Han PUA glyph).
 * @param {string} text */
const isPua = text => /^[\uE000-\uF8FF]$/u.test(text)

/**
 * Five-stroke code (`h`/`s`/`p`/`n`/`z`) for a zi.tools stroke chain `#(...)`, or null if the
 * text is not a recognized chain.
 * @param {string} chain
 * @returns {string | null}
 */
export function chainStrokeOrder(chain) {
  const match = /^#\((.*)\)$/su.exec(chain)
  if (!match) return null
  const chars = [...match[1]]
  let out = ''
  for (let at = 0; at < chars.length; at++) {
    let ch = chars[at]
    if (ch === '-') {
      ch = chars[++at]
      if (ch === undefined) return null
    }
    if (ch === 'z' && at === chars.length - 1) break
    if (ch === 'b') continue
    if (ch === 'x' && /\d/.test(chars[at + 1] ?? '')) { at++; continue }
    if (STROKE_LETTER[ch]) { out += STROKE_LETTER[ch]; continue }
    const cp = ch.codePointAt(0) ?? 0
    if ((cp >= 0x31c0 && cp <= 0x31ef) || TURNING_STROKES.includes(ch)) { out += 'z'; continue }
    const unit = CHAIN_UNIT.exec(chars.slice(at).join(''))?.[0]
    if (unit) {
      at += unit.length - 1
      if (unit === 'H' || unit === 'T') out += 'h'
      else if (unit === 'S' || unit === 'Sg') out += 's'
      else if (unit === 'P' || unit === 'Pg') out += 'p'
      else if (unit === 'D' || unit === 'N' || unit === 'J' || unit === 'Ng') out += 'n'
      else out += 'z'
      continue
    }
    return null
  }
  return out || null
}

/**
 * @typedef {object} FormStrokeInfo
 * @property {number | null} strokes Derived or recorded stroke count.
 * @property {string[]} orders Five-stroke order codes (`h`/`s`/`p`/`n`/`z`).
 * @property {string | null} first First-stroke letter (`h`/`s`/`p`/`n`/`z`), if known.
 */

/**
 * @typedef {object} StrokeSources
 * @property {Map<string, { strokes: number | null, first: '横' | '豎' | '撇' | '點' | '折' | null }> | null} [hanRecords]
 * @property {Map<string, { strokes: number | null, first: '横' | '豎' | '撇' | '點' | '折' | null }> | null} [partRecords]
 * @property {Map<string, string[]> | null} [orders]
 */

/**
 * Derive stroke counts, first strokes, and five-stroke writing orders for every form in `doc`.
 * Works progressively: runs with whatever subset of `hanRecords`, `partRecords`, and `orders` has
 * loaded so far.
 * @param {import('../../src/core/custom-components.js').CustomComponentsData} doc
 * @param {StrokeSources} [sources]
 * @returns {Map<string, FormStrokeInfo>}
 */
export function deriveFormStrokes(doc, sources = {}) {
  const hanRecords = sources.hanRecords ?? null
  const partRecords = sources.partRecords ?? null
  const orders = sources.orders ?? null

  const componentsByText = new Map(doc.components.map(row => [row.text, row]))
  /** Map any form identifier (`&X-00053;`) or name (`{53}`, `&CDP-8964;`) to its form entry. */
  const formByRef = new Map()
  for (const form of doc.forms ?? []) {
    formByRef.set(`&${form.id};`, form)
    for (const name of form.names) formByRef.set(name, form)
  }

  /** @type {Map<string, number | null>} */
  const countCache = new Map()
  /** @type {Map<string, string[]>} */
  const orderCache = new Map()

  /** @param {string} ch @param {Set<string>} seen @param {{ blocked: boolean }} state @returns {number | null} */
  function leafCount(ch, seen, state) {
    if (ch.startsWith('#(')) {
      const chain = chainStrokeOrder(ch)
      return chain ? chain.length : null
    }
    const han = hanRecords?.get(ch)?.strokes
    if (han != null) return han
    const part = partRecords?.get(ch)?.strokes
    if (part != null) return part
    const cp = ch.codePointAt(0) ?? 0
    if (cp >= 0x31c0 && cp <= 0x31ef) return 1
    if (STROKE_LETTER[ch] || TURNING_STROKES.includes(ch)) return 1
    const order = orders?.get(ch)
    if (order?.length) return Math.min(...order.map(code => code.length))
    const ref = formByRef.get(ch)
    if (ref) {
      if (seen.has(ref.id)) { state.blocked = true; return null }
      return countForForm(ref, seen)
    }
    return null
  }

  /** @param {string} text @param {Set<string>} seen @param {{ blocked: boolean }} state @returns {number | null} */
  function exprCount(text, seen, state) {
    if (!text || isPua(text)) return null
    const parsed = parse(text, { open: true })
    if (parsed.problem || parsed.tree == null) return null
    /** @param {import('../../src/core/ids.js').Part} node @returns {number | null} */
    function walk(node) {
      if (node == null) return null
      if (typeof node === 'string') return leafCount(node, seen, state)
      if (!isNode(node)) return null
      if (node.op === '↔' || node.op === '↷' || node.op === '⿾' || node.op === '⿿') return walk(node.parts[0])
      if (node.op === '㇯') {
        const whole = walk(node.parts[0]), removed = walk(node.parts[1])
        return whole != null && removed != null && whole > removed ? whole - removed : null
      }
      let sum = 0
      for (const part of node.parts) {
        const n = walk(part)
        if (n == null) return null
        sum += n
      }
      return sum
    }
    return walk(parsed.tree)
  }

  /** @param {{ id: string, names: string[] }} form @param {Set<string>} seen @returns {number | null} */
  function countForForm(form, seen) {
    if (countCache.has(form.id)) return /** @type {number | null} */ (countCache.get(form.id))
    seen.add(form.id)
    const state = { blocked: false }
    const named = form.names.flatMap(name => componentsByText.get(name) ?? [])
    let result = /** @type {number | null} */ (null)
    for (const name of form.names) {
      const recorded = partRecords?.get(name)?.strokes
      if (recorded != null) { result = recorded; break }
    }
    if (result == null) {
      for (const comp of named) {
        const fromFragment = comp.fragment ? exprCount(comp.fragment, seen, state) : null
        if (fromFragment != null) { result = fromFragment; break }
        const fromDraw = comp.draw ? exprCount(comp.draw, seen, state) : null
        if (fromDraw != null) { result = fromDraw; break }
      }
    }
    if (result == null) {
      for (const name of form.names) {
        const direct = exprCount(name, seen, state)
        if (direct != null) { result = direct; break }
      }
    }
    if (result == null) {
      for (const comp of named) {
        for (const eq of /** @type {any[]} */ (comp.equivalents ?? [])) {
          if (eq.status !== 'verified') continue
          const fromEq = exprCount(eq.text, seen, state)
          if (fromEq != null) { result = fromEq; break }
        }
        if (result != null) break
        if (comp.character?.text) {
          const fromChar = exprCount(comp.character.text, seen, state)
          if (fromChar != null) { result = fromChar; break }
        }
      }
    }
    if (result == null) {
      /** @type {Map<number, number>} */
      const votes = new Map()
      for (const comp of named) {
        for (const sub of /** @type {string[]} */ (/** @type {any} */ (comp).subtractions ?? [])) {
          const n = exprCount(sub, seen, state)
          if (n != null) votes.set(n, (votes.get(n) ?? 0) + 1)
        }
      }
      if (votes.size) {
        result = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
      }
    }
    seen.delete(form.id)
    if (result != null || !state.blocked) countCache.set(form.id, result)
    return result
  }

  /** @param {string} ch @param {Set<string>} seen @param {{ blocked: boolean }} state @returns {string[] | null} */
  function leafOrders(ch, seen, state) {
    if (ch.startsWith('#(')) {
      const chain = chainStrokeOrder(ch)
      return chain ? [chain] : null
    }
    const found = orders?.get(ch)
    if (found?.length) return found
    if (STROKE_LETTER[ch]) return [STROKE_LETTER[ch]]
    const cp = ch.codePointAt(0) ?? 0
    if ((cp >= 0x31c0 && cp <= 0x31ef) || TURNING_STROKES.includes(ch)) return ['z']
    const ref = formByRef.get(ch)
    if (ref) {
      if (seen.has(ref.id)) { state.blocked = true; return null }
      const sub = ordersForForm(ref, seen)
      return sub.length ? sub : null
    }
    return null
  }

  /** @param {string} text @param {Set<string>} seen @param {{ blocked: boolean }} state @returns {string[] | null} */
  function exprOrders(text, seen, state) {
    if (!text || isPua(text)) return null
    const parsed = parse(text, { open: true })
    if (parsed.problem || parsed.tree == null) return null
    /** @param {import('../../src/core/ids.js').Part} node @returns {string[] | null} */
    function walk(node) {
      if (node == null) return null
      if (typeof node === 'string') return leafOrders(node, seen, state)
      if (!isNode(node)) return null
      if (node.op === '↔' || node.op === '↷' || node.op === '⿾' || node.op === '⿿') return null
      if (node.op === '㇯') {
        const whole = walk(node.parts[0]), removed = walk(node.parts[1])
        if (!whole || !removed) return null
        /** @type {Set<string>} */
        const out = new Set()
        for (const a of whole) {
          for (const b of removed) {
            if (a.length > b.length) {
              if (a.startsWith(b)) out.add(a.slice(b.length))
              if (a.endsWith(b)) out.add(a.slice(0, a.length - b.length))
            }
          }
        }
        return out.size ? [...out] : null
      }
      // Full surround (⿴): 囗 closes with its final horizontal after the interior is written.
      // Other full surrounds have non-trivial closing strokes, so leave them to subtraction consensus.
      if (node.op === '⿴') {
        if (node.parts[0] !== '囗') return null
        const inner = walk(node.parts[1])
        if (!inner?.length) return null
        return inner.slice(0, 6).map(code => `sz${code}h`)
      }
      let acc = ['']
      for (const part of node.parts) {
        const list = walk(part)
        if (!list?.length) return null
        /** @type {string[]} */
        const next = []
        for (const a of acc) {
          for (const b of list.slice(0, 3)) {
            if (next.length < 8) next.push(a + b)
          }
        }
        acc = next
      }
      return acc
    }
    return walk(parsed.tree)
  }

  /** @param {{ id: string, names: string[] }} form @param {Set<string>} seen @returns {string[]} */
  function ordersForForm(form, seen) {
    const cached = orderCache.get(form.id)
    if (cached) return cached
    seen.add(form.id)
    const state = { blocked: false }
    const named = form.names.flatMap(name => componentsByText.get(name) ?? [])
    /** @type {Set<string>} */
    const collected = new Set()
    /** @param {string[] | null} list */
    const add = list => {
      if (!list) return
      for (const code of list) {
        if (collected.size < 6) collected.add(code)
      }
    }
    for (const comp of named) {
      if (comp.fragment) add(exprOrders(comp.fragment, seen, state))
      if (comp.draw) add(exprOrders(comp.draw, seen, state))
    }
    for (const name of form.names) add(exprOrders(name, seen, state))
    if (!collected.size) {
      for (const comp of named) {
        for (const eq of /** @type {any[]} */ (comp.equivalents ?? [])) {
          if (eq.status === 'verified') add(exprOrders(eq.text, seen, state))
        }
        if (comp.character?.text) add(exprOrders(comp.character.text, seen, state))
      }
    }
    if (!collected.size) {
      /** @type {Map<string, number>} */
      const votes = new Map()
      for (const comp of named) {
        for (const sub of /** @type {string[]} */ (/** @type {any} */ (comp).subtractions ?? [])) {
          const derived = exprOrders(sub, seen, state)
          if (derived) for (const code of derived) votes.set(code, (votes.get(code) ?? 0) + 1)
        }
      }
      if (votes.size) {
        const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)
        const top = ranked[0][1]
        for (const [code, count] of ranked) {
          if (count < top && collected.size >= 2) break
          if (collected.size < 6) collected.add(code)
        }
      }
    }
    seen.delete(form.id)
    const out = [...collected]
    if (out.length || !state.blocked) orderCache.set(form.id, out)
    return out
  }

  /** @type {Map<string, FormStrokeInfo>} */
  const result = new Map()
  for (const form of doc.forms ?? []) {
    const strokes = countForForm(form, new Set())
    const formOrders = ordersForForm(form, new Set())
    let first = formOrders[0]?.[0] ?? null
    if (!first) {
      for (const name of form.names) {
        const cls = partRecords?.get(name)?.first ?? hanRecords?.get(name)?.first ?? null
        if (cls && FIRST_CLASS_LETTER[cls]) { first = FIRST_CLASS_LETTER[cls]; break }
      }
    }
    const finalStrokes = strokes ?? (formOrders.length ? Math.min(...formOrders.map(code => code.length)) : null)
    result.set(form.id, { strokes: finalStrokes, orders: formOrders, first })
  }
  return result
}

/**
 * Shortest stroke count among a form's orders that start with `typed`, or null if none match.
 * Falls back to `info.first` for single-stroke prefixes when full orders are absent.
 * @param {FormStrokeInfo | undefined} info
 * @param {string} typed
 * @returns {number | null}
 */
export function matchFormStrokeOrder(info, typed) {
  if (!typed) return info?.strokes ?? null
  if (!info) return null
  const matched = strokesFrom(info.orders, typed)
  if (matched !== null) return matched
  if (typed.length === 1 && info.first === typed) return info.strokes ?? 1
  return null
}

/**
 * The stroke letters (`h`, `s`, `p`, `n`, `z`) that at least one row in `rows` continues with after `typed`.
 * @param {Iterable<{ id: string }>} rows
 * @param {Map<string, FormStrokeInfo>} strokeMap
 * @param {string} typed
 * @returns {Set<string>}
 */
export function nextFormStrokes(rows, strokeMap, typed) {
  /** @type {Set<string>} */
  const next = new Set()
  for (const row of rows) {
    const info = strokeMap.get(row.id)
    if (!info) continue
    for (const code of info.orders) {
      if (code.length > typed.length && code.startsWith(typed)) next.add(code[typed.length])
    }
    if (!typed && info.first) next.add(info.first)
  }
  return next
}

/**
 * Whether `strokes` satisfies the chosen stroke-count filter chip.
 * @param {number | null | undefined} strokes
 * @param {number | 'tail' | 'unknown' | null | undefined} filter
 * @param {number} [tail]
 * @returns {boolean}
 */
export function matchesStrokeCount(strokes, filter, tail = STROKE_TAIL) {
  if (filter == null) return true
  if (filter === 'unknown') return strokes == null
  if (filter === 'tail') return strokes != null && strokes >= tail
  return strokes === filter
}
