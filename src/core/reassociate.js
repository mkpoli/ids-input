// @ts-check
// Geometrically faithful structural reassociation of IDS trees:
// - Same-axis associativity: ⿰/⿲ and ⿱/⿳
// - Enclosure reassociation: E(E(A, B), C) ↔ E(A, {⿱, ⿰, E}(B, C))
//   e.g. ⿸尼日 → ⿸(⿸尸匕)日 → ⿸尸(⿱匕日) (which contracts to ⿸尸旨 = 㞓),
//   or ⿸床木 → ⿸(⿸广木)木 → ⿸广(⿰木木) (which contracts to ⿸广林 = 麻).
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

  // Same-axis associativity: ⿰/⿲ and ⿱/⿳
  if (node.op === '⿰' || node.op === '⿱') {
    const op2 = node.op
    const op3 = op2 === '⿰' ? '⿲' : '⿳'
    const [left, right] = node.parts
    if (left !== undefined && right !== undefined) {
      for (const l of openMatching(left, expand, op => op === op2)) {
        if (l.parts.length !== 2) continue
        const [a, b] = l.parts
        add({ op: op3, parts: [a, b, right] })
        add({ op: op2, parts: [a, { op: op2, parts: [b, right] }] })
      }
      for (const r of openMatching(right, expand, op => op === op2)) {
        if (r.parts.length !== 2) continue
        const [b, c] = r.parts
        add({ op: op3, parts: [left, b, c] })
        add({ op: op2, parts: [{ op: op2, parts: [left, b] }, c] })
      }
    }
  } else if (node.op === '⿲' || node.op === '⿳') {
    const op2 = node.op === '⿲' ? '⿰' : '⿱'
    const [a, b, c] = node.parts
    if (a !== undefined && b !== undefined && c !== undefined) {
      add({ op: op2, parts: [{ op: op2, parts: [a, b] }, c] })
      add({ op: op2, parts: [a, { op: op2, parts: [b, c] }] })
    }
  } else if (ENCLOSURE_OPERATORS.has(node.op) && node.parts.length === 2) {
    const enc = node.op
    const [outer, inner] = node.parts
    // Left-nested enclosure → right-nested: E(E(A, B), C) → E(A, {⿱, ⿰, E}(B, C))
    for (const o of openMatching(outer, expand, op => op === enc)) {
      if (o.parts.length !== 2) continue
      const [a, b] = o.parts
      add({ op: enc, parts: [a, { op: '⿱', parts: [b, inner] }] })
      add({ op: enc, parts: [a, { op: '⿰', parts: [b, inner] }] })
      add({ op: enc, parts: [a, { op: enc, parts: [b, inner] }] })
    }
    // Right-nested enclosure → left-nested: E(A, {⿱, ⿰, E}(B, C)) → E(E(A, B), C)
    for (const n of openMatching(inner, expand, op => op === '⿱' || op === '⿰' || op === enc)) {
      if (n.parts.length !== 2) continue
      const [b, c] = n.parts
      add({ op: enc, parts: [{ op: enc, parts: [outer, b] }, c] })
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
