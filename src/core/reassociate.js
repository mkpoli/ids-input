// @ts-check
// Geometrically faithful structural reassociation of IDS trees:
// - Same-axis associativity (3-part and 4-part): ⿰/⿲ and ⿱/⿳
// - 2×2 grid transposition: ⿱(⿰ A B)(⿰ C D) ↔ ⿰(⿱ A C)(⿱ B D)
// - Enclosure reassociation (2-part and 3-part inner):
//   E(E(A, B), C) ↔ E(A, {⿱, ⿰, E}(B, C))
//   E(A, {⿲, ⿳}(B, C, D)) ↔ E(E(A, B), {⿰, ⿱}(C, D)) / E(E(A, {⿰, ⿱}(B, C)), D)
// - Overlay associativity (order-preserving): ⿻(⿻ A B) C ↔ ⿻ A (⿻ B C)
// - Split full-enclosure: ⿴({⿰, ⿱}(A, B), C) ↔ {⿲, ⿳}(A, C, B) ↔ {⿰, ⿱}({⿰, ⿱}(A, C), B) / {⿰, ⿱}(A, {⿰, ⿱}(C, B))
import { isNode, write } from './ids.js'

/** @typedef {import('./ids.js').Part} Part */
/** @typedef {import('./ids.js').Node} Node */

/** Enclosure operators whose frame surrounds its inner operand from one or more sides. */
export const ENCLOSURE_OPERATORS = new Set(['⿸', '⿹', '⿺', '⿵', '⿶', '⿷', '⿴', '⿼', '⿽'])

/** Plain node without notes, marks, or missing slots. @param {Part} part @returns {Node | null} */
function plainNode(part) {
  if (!isNode(part) || part.note || part.marks) return null
  return part
}

/**
 * Expand `part` into candidate plain nodes matching `matchOp`: either `part` itself if it is
 * already a matching node, or one-level decompositions of a leaf component via `expand`.
 * @param {Part} part
 * @param {(char: string) => Node[]} expand
 * @param {(op: string) => boolean} matchOp
 * @returns {Node[]}
 */
function openMatching(part, expand, matchOp) {
  const node = plainNode(part)
  if (node) return matchOp(node.op) ? [node] : []
  if (typeof part !== 'string') return []
  return expand(part).filter(candidate => !candidate.note && !candidate.marks && matchOp(candidate.op))
}

/**
 * Emit all binary/ternary groupings of four parts `[a, b, c, d]` along one axis (`op2` / `op3`).
 * @param {string} op2 @param {string} op3 @param {[Part, Part, Part, Part]} quad @param {(node: Node) => void} add
 */
function emitQuadAxis(op2, op3, [a, b, c, d], add) {
  add({ op: op2, parts: [{ op: op2, parts: [a, b] }, { op: op2, parts: [c, d] }] })
  add({ op: op2, parts: [{ op: op3, parts: [a, b, c] }, d] })
  add({ op: op2, parts: [a, { op: op3, parts: [b, c, d] }] })
  add({ op: op3, parts: [{ op: op2, parts: [a, b] }, c, d] })
  add({ op: op3, parts: [a, { op: op2, parts: [b, c] }, d] })
  add({ op: op3, parts: [a, b, { op: op2, parts: [c, d] }] })
  add({ op: op2, parts: [{ op: op2, parts: [{ op: op2, parts: [a, b] }, c] }, d] })
  add({ op: op2, parts: [a, { op: op2, parts: [b, { op: op2, parts: [c, d] }] }] })
}

/**
 * One-step local structural reassociations at the root of `part`.
 * @param {Part} part
 * @param {(char: string) => Node[]} expand
 * @returns {Node[]}
 */
export function localReassociations(part, expand) {
  const node = plainNode(part)
  if (!node) return []
  /** @type {Node[]} */
  const out = []
  const seen = new Set([write(node)])
  /** @param {Node} candidate */
  const add = candidate => {
    const key = write(candidate)
    if (seen.has(key)) return
    seen.add(key)
    out.push(candidate)
  }

  // Same-axis associativity (3-part and 4-part) and 2×2 grid transposition: ⿰/⿲ and ⿱/⿳
  if (node.op === '⿰' || node.op === '⿱') {
    const op2 = node.op
    const op3 = op2 === '⿰' ? '⿲' : '⿳'
    const perp = op2 === '⿰' ? '⿱' : '⿰'
    const [left, right] = node.parts
    if (left !== undefined && right !== undefined) {
      const leftSame2 = openMatching(left, expand, op => op === op2).filter(n => n.parts.length === 2)
      const rightSame2 = openMatching(right, expand, op => op === op2).filter(n => n.parts.length === 2)
      for (const l of leftSame2) {
        const [a, b] = l.parts
        add({ op: op3, parts: [a, b, right] })
        add({ op: op2, parts: [a, { op: op2, parts: [b, right] }] })
        add({ op: '⿴', parts: [{ op: op2, parts: [a, right] }, b] })
      }
      for (const r of rightSame2) {
        const [b, c] = r.parts
        add({ op: op3, parts: [left, b, c] })
        add({ op: op2, parts: [{ op: op2, parts: [left, b] }, c] })
        add({ op: '⿴', parts: [{ op: op2, parts: [left, c] }, b] })
      }
      // 4-part same-axis: op2(op2(A, B), op2(C, D)) or op2(op3(A, B, C), D) or op2(A, op3(B, C, D))
      for (const l of leftSame2) {
        for (const r of rightSame2) emitQuadAxis(op2, op3, [l.parts[0], l.parts[1], r.parts[0], r.parts[1]], add)
      }
      for (const l of openMatching(left, expand, op => op === op3)) {
        if (l.parts.length === 3) emitQuadAxis(op2, op3, [l.parts[0], l.parts[1], l.parts[2], right], add)
      }
      for (const r of openMatching(right, expand, op => op === op3)) {
        if (r.parts.length === 3) emitQuadAxis(op2, op3, [left, r.parts[0], r.parts[1], r.parts[2]], add)
      }
      // 2×2 grid transposition: ⿱(⿰ A B)(⿰ C D) ↔ ⿰(⿱ A C)(⿱ B D)
      const leftPerp = openMatching(left, expand, op => op === perp).filter(n => n.parts.length === 2)
      const rightPerp = openMatching(right, expand, op => op === perp).filter(n => n.parts.length === 2)
      for (const l of leftPerp) {
        for (const r of rightPerp) {
          add({ op: perp, parts: [{ op: op2, parts: [l.parts[0], r.parts[0]] }, { op: op2, parts: [l.parts[1], r.parts[1]] }] })
        }
      }
    }
  } else if (node.op === '⿲' || node.op === '⿳') {
    const op2 = node.op === '⿲' ? '⿰' : '⿱'
    const op3 = node.op
    const [a, b, c] = node.parts
    if (a !== undefined && b !== undefined && c !== undefined) {
      add({ op: op2, parts: [{ op: op2, parts: [a, b] }, c] })
      add({ op: op2, parts: [a, { op: op2, parts: [b, c] }] })
      // 4-part same-axis: op3 with one binary child along the same axis
      for (let i = 0; i < 3; i++) {
        for (const sub of openMatching(node.parts[i], expand, op => op === op2)) {
          if (sub.parts.length !== 2) continue
          const flat = [...node.parts.slice(0, i), ...sub.parts, ...node.parts.slice(i + 1)]
          if (flat.length === 4) emitQuadAxis(op2, op3, /** @type {[Part, Part, Part, Part]} */ (flat), add)
        }
      }
      // Split frame: {⿲, ⿳}(A, B, C) → ⿴({⿰, ⿱}(A, C), B)
      add({ op: '⿴', parts: [{ op: op2, parts: [a, c] }, b] })
    }
  } else if (ENCLOSURE_OPERATORS.has(node.op) && node.parts.length === 2) {
    const enc = node.op
    const [outer, inner] = node.parts
    // Left-nested enclosure → right-nested: E(E(A, B), C) → E(A, {⿱, ⿰, E}(B, C))
    const outerEnc = openMatching(outer, expand, op => op === enc).filter(n => n.parts.length === 2)
    for (const o of outerEnc) {
      const [a, b] = o.parts
      add({ op: enc, parts: [a, { op: '⿱', parts: [b, inner] }] })
      add({ op: enc, parts: [a, { op: '⿰', parts: [b, inner] }] })
      add({ op: enc, parts: [a, { op: enc, parts: [b, inner] }] })
      // 3-part inner: E(E(A, B), {⿰, ⿱}(C, D)) → E(A, {⿲, ⿳}(B, C, D))
      for (const n of openMatching(inner, expand, op => op === '⿰' || op === '⿱')) {
        if (n.parts.length !== 2) continue
        const op3 = n.op === '⿰' ? '⿲' : '⿳'
        add({ op: enc, parts: [a, { op: op3, parts: [b, n.parts[0], n.parts[1]] }] })
      }
      // 3-part inner: E(E(A, {⿰, ⿱}(B, C)), D) → E(A, {⿲, ⿳}(B, C, D))
      for (const bNode of openMatching(b, expand, op => op === '⿰' || op === '⿱')) {
        if (bNode.parts.length !== 2) continue
        const op3 = bNode.op === '⿰' ? '⿲' : '⿳'
        add({ op: enc, parts: [a, { op: op3, parts: [bNode.parts[0], bNode.parts[1], inner] }] })
      }
    }
    // Right-nested enclosure → left-nested: E(A, {⿱, ⿰, E}(B, C)) → E(E(A, B), C)
    for (const n of openMatching(inner, expand, op => op === '⿱' || op === '⿰' || op === enc)) {
      if (n.parts.length !== 2) continue
      const [b, c] = n.parts
      add({ op: enc, parts: [{ op: enc, parts: [outer, b] }, c] })
    }
    // 3-part inner: E(A, {⿲, ⿳}(B, C, D)) → E(E(A, B), {⿰, ⿱}(C, D)) and E(E(A, {⿰, ⿱}(B, C)), D)
    for (const n of openMatching(inner, expand, op => op === '⿲' || op === '⿳')) {
      if (n.parts.length !== 3) continue
      const op2 = n.op === '⿲' ? '⿰' : '⿱'
      const [b, c, d] = n.parts
      add({ op: enc, parts: [{ op: enc, parts: [outer, b] }, { op: op2, parts: [c, d] }] })
      add({ op: enc, parts: [{ op: enc, parts: [outer, { op: op2, parts: [b, c] }] }, d] })
    }
    // Split full-enclosure: ⿴({⿰, ⿱}(A, B), C) → {⿲, ⿳}(A, C, B) and binary-nested {⿰, ⿱} equivalents
    if (enc === '⿴') {
      for (const n of openMatching(outer, expand, op => op === '⿰' || op === '⿱')) {
        if (n.parts.length !== 2) continue
        const [a, b] = n.parts
        const op2 = n.op
        const op3 = op2 === '⿰' ? '⿲' : '⿳'
        add({ op: op3, parts: [a, inner, b] })
        add({ op: op2, parts: [{ op: op2, parts: [a, inner] }, b] })
        add({ op: op2, parts: [a, { op: op2, parts: [inner, b] }] })
      }
    }
  } else if (node.op === '⿻' && node.parts.length === 2) {
    // Order-preserving overlay associativity: ⿻(⿻ A B) C ↔ ⿻ A (⿻ B C)
    const [left, right] = node.parts
    for (const l of openMatching(left, expand, op => op === '⿻')) {
      if (l.parts.length === 2) add({ op: '⿻', parts: [l.parts[0], { op: '⿻', parts: [l.parts[1], right] }] })
    }
    for (const r of openMatching(right, expand, op => op === '⿻')) {
      if (r.parts.length === 2) add({ op: '⿻', parts: [{ op: '⿻', parts: [left, r.parts[0]] }, r.parts[1]] })
    }
  }

  return out
}

/**
 * Structurally reassociated trees derived from `tree` (at the root and one level inside children),
 * excluding `tree` itself, bounded by `limit`.
 * @param {Part} tree
 * @param {(char: string) => Node[]} expand
 * @param {{ limit?: number }} [options]
 * @returns {Node[]}
 */
export function reassociateTrees(tree, expand, { limit = 64 } = {}) {
  const root = plainNode(tree)
  if (!root || limit <= 0) return []
  /** @type {Node[]} */
  const out = []
  const seen = new Set([write(root)])
  /** @param {Node} candidate */
  const add = candidate => {
    if (out.length >= limit) return false
    const key = write(candidate)
    if (seen.has(key)) return true
    seen.add(key)
    out.push(candidate)
    return out.length < limit
  }

  for (const candidate of localReassociations(root, expand)) {
    if (!add(candidate)) return out
  }

  // Also reassociate inside each child subtree so e.g. ⿰亻⿸尼日 → ⿰亻⿸尸⿱匕日 resolves.
  for (let i = 0; i < root.parts.length; i++) {
    const child = root.parts[i]
    if (!isNode(child)) continue
    const sub = reassociateTrees(child, expand, { limit: Math.min(16, limit - out.length) })
    for (const rewritten of sub) {
      const parts = root.parts.slice()
      parts[i] = rewritten
      if (!add({ op: root.op, parts })) return out
    }
  }

  return out
}

/**
 * Pure node-level split full-enclosure rewrite (no component expansion):
 * `⿴(⿰AB)C ↔ ⿲ACB` and `⿴(⿱AB)C ↔ ⿳ACB`.
 * @param {Part} part
 * @returns {Node[]}
 */
export function splitEnclosureRewrites(part) {
  const node = plainNode(part)
  if (!node) return []
  if (node.op === '⿴' && node.parts.length === 2) {
    const [outer, inner] = node.parts
    const split = plainNode(outer)
    if (split && (split.op === '⿰' || split.op === '⿱') && split.parts.length === 2) {
      const [a, b] = split.parts
      return [{ op: split.op === '⿰' ? '⿲' : '⿳', parts: [a, inner, b] }]
    }
  } else if ((node.op === '⿲' || node.op === '⿳') && node.parts.length === 3) {
    const [a, c, b] = node.parts
    return [{ op: '⿴', parts: [{ op: node.op === '⿲' ? '⿰' : '⿱', parts: [a, b] }, c] }]
  }
  return []
}
