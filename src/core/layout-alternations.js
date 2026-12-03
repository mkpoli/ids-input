// @ts-check
// Component-anchored positional/layout alternations (異構字 / IDS tree rotations).
// Each rule rewrites a 2-ary IDS node when a specific moving or spanning component (`anchor`)
// sits in the rule's slot: e.g. `bottom_span_r` anchored on 灬 rewrites `⿰亻⿱隹灬` ↔ `⿱⿰亻隹灬`,
// `bottom_span_l` on 灬 rewrites `⿰⿱{68}灬犬` ↔ `⿱⿰{68}犬灬`, `lr_to_tb` on 山 rewrites
// `⿰山夆` ↔ `⿱山夆`, and `flip_lr` on 禾 rewrites `⿰禾火` ↔ `⿰火禾`.
import { isNode, splitMarks, write } from './ids.js'

/** @typedef {import('./ids.js').Part} Part */
/** @typedef {import('./ids.js').Node} Node */

/**
 * Component-anchored layout rules attested from CJK variant graphs (≥2 pairs, ≥30% held-out
 * agreement). Each key names a structural rewrite rule and its value lists the anchor components.
 * @type {Readonly<Record<string, string>>}
 */
export const LAYOUT_ALTERNATIONS = Object.freeze({
  bottom_span_l: '心灬',
  bottom_span_r: '土日木灬',
  flip_lr: '出危去句各夋多失宣尚扁斤曾瓜瓦番皮禾羽舌舟芻虎蜀谷赤酉音頁馬骨鳥鼠鼻女',
  flip_tb: '山羽非鹿龍',
  lr_to_tb: '山工田白目羽臼',
  lr_to_tb_rev: '不亡其分列制加勿厥奴安宛封工差弗從我或戚折敄敖敦敫斬斯既旣松析此比氏沙畾般莫辟辰隋雍高鬼鳥龍',
  top_span_l: '𥫗',
  top_span_r: '穴',
})

/** Enclosure operators whose scope may shift between one side of ⿰ and the whole character. */
const ENCLOSURES = new Set(['⿸', '⿺', '⿵', '⿹'])

/** Build a lookup set of `${rule}:${anchor}` keys from a rule-to-anchors map.
 * @param {Readonly<Record<string, string>>} table @returns {Set<string>} */
export function buildLayoutRuleSet(table) {
  /** @type {Set<string>} */
  const set = new Set()
  for (const [rule, anchors] of Object.entries(table)) {
    for (const anchor of anchors) set.add(`${rule}:${anchor}`)
  }
  return set
}

/** Parse a `rule<TAB>anchor...` TSV table into a `${rule}:${anchor}` set.
 * @param {string} text @returns {Set<string>} */
export function parseLayoutRules(text) {
  /** @type {Set<string>} */
  const set = new Set()
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\r$/, '')
    if (!line || line.startsWith('#')) continue
    const [rule, anchor] = line.split('\t')
    if (rule && anchor && rule !== 'rule') set.add(`${rule}:${anchor}`)
  }
  return set
}

/** Default set of component-anchored layout alternation rules. */
export const DEFAULT_LAYOUT_RULES = buildLayoutRuleSet(LAYOUT_ALTERNATIONS)

/** Plain leaf component without marks. @param {Part} part @returns {string | null} */
function plainLeaf(part) {
  if (typeof part !== 'string') return null
  const { base, marks } = splitMarks(part)
  return !marks && typeof base === 'string' ? base : null
}

/** Plain 2-ary node without notes or marks. @param {Part} part @param {string} [op] @returns {Node | null} */
function plainBinary(part, op) {
  if (!isNode(part) || part.note || part.marks || part.parts.length !== 2) return null
  if (part.parts[0] === null || part.parts[1] === null) return null
  if (op !== undefined && part.op !== op) return null
  return part
}

/**
 * Elementary layout alternations of `part` gated by `rules`.
 * Returns distinct rewritten `Node` trees (preserving no input node unchanged).
 * @param {Part} part
 * @param {ReadonlySet<string> | null} [rules]
 * @returns {Node[]}
 */
export function layoutAlternations(part, rules = DEFAULT_LAYOUT_RULES) {
  if (!rules || rules.size === 0) return []
  const node = plainBinary(part)
  if (!node) return []
  const [p, q] = /** @type {[Part, Part]} */ (node.parts)
  /** @type {Node[]} */
  const out = []
  /** @type {Set<string>} */
  const seen = new Set([write(node)])

  /** @param {string} rule @param {string | null} anchor @param {Node} cand */
  const add = (rule, anchor, cand) => {
    if (!anchor || !rules.has(`${rule}:${anchor}`)) return
    const key = write(cand)
    if (seen.has(key)) return
    seen.add(key)
    out.push(cand)
  }

  if (node.op === '⿰') {
    const lp = plainLeaf(p), lq = plainLeaf(q)
    add('lr_to_tb', lp, { op: '⿱', parts: [p, q] })
    add('flip_lr', lp, { op: '⿰', parts: [q, p] })
    add('lr_to_tb_rev', lq, { op: '⿱', parts: [q, p] })
    add('flip_lr', lq, { op: '⿰', parts: [q, p] })

    const leftTb = plainBinary(p, '⿱')
    if (leftTb) {
      const [a, b] = leftTb.parts
      add('bottom_span_l', plainLeaf(b), { op: '⿱', parts: [{ op: '⿰', parts: [a, q] }, b] })
      add('top_span_l', plainLeaf(a), { op: '⿱', parts: [a, { op: '⿰', parts: [b, q] }] })
    }
    const rightTb = plainBinary(q, '⿱')
    if (rightTb) {
      const [a, b] = rightTb.parts
      add('bottom_span_r', plainLeaf(b), { op: '⿱', parts: [{ op: '⿰', parts: [p, a] }, b] })
      add('top_span_r', plainLeaf(a), { op: '⿱', parts: [a, { op: '⿰', parts: [p, b] }] })
    }
    const leftEnc = plainBinary(p)
    if (leftEnc && ENCLOSURES.has(leftEnc.op)) {
      const [e, a] = leftEnc.parts
      add(`enclose_l_${leftEnc.op}`, plainLeaf(e), { op: leftEnc.op, parts: [e, { op: '⿰', parts: [a, q] }] })
    }
    const rightEnc = plainBinary(q)
    if (rightEnc && ENCLOSURES.has(rightEnc.op)) {
      const [e, a] = rightEnc.parts
      add(`enclose_r_${rightEnc.op}`, plainLeaf(e), { op: rightEnc.op, parts: [e, { op: '⿰', parts: [p, a] }] })
    }
  } else if (node.op === '⿱') {
    const lp = plainLeaf(p), lq = plainLeaf(q)
    add('lr_to_tb', lp, { op: '⿰', parts: [p, q] })
    add('lr_to_tb_rev', lp, { op: '⿰', parts: [q, p] })
    add('flip_tb', lp, { op: '⿱', parts: [q, p] })
    add('flip_tb', lq, { op: '⿱', parts: [q, p] })

    const topLr = plainBinary(p, '⿰')
    if (topLr && lq) {
      const [a, b] = topLr.parts
      add('bottom_span_l', lq, { op: '⿰', parts: [{ op: '⿱', parts: [a, q] }, b] })
      add('bottom_span_r', lq, { op: '⿰', parts: [a, { op: '⿱', parts: [b, q] }] })
    }
    const botLr = plainBinary(q, '⿰')
    if (botLr && lp) {
      const [a, b] = botLr.parts
      add('top_span_l', lp, { op: '⿰', parts: [{ op: '⿱', parts: [p, a] }, b] })
      add('top_span_r', lp, { op: '⿰', parts: [a, { op: '⿱', parts: [p, b] }] })
    }
  } else if (ENCLOSURES.has(node.op)) {
    const lp = plainLeaf(p), innerLr = plainBinary(q, '⿰')
    if (lp && innerLr) {
      const [a, b] = innerLr.parts
      add(`enclose_l_${node.op}`, lp, { op: '⿰', parts: [{ op: node.op, parts: [p, a] }, b] })
      add(`enclose_r_${node.op}`, lp, { op: '⿰', parts: [a, { op: node.op, parts: [p, b] }] })
    }
  }

  return out
}
