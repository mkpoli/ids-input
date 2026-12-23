// @ts-check
import { yaoOccurrences, selectYao } from '@han-compose/composer/yao-occurrences'
import { yaoFamily } from '@han-compose/composer/yao-catalogue'
import { silkOccurrences, selectSilkBottom } from '@han-compose/composer/silk-occurrences'
import { silkBottomFamily } from '@han-compose/composer/silk-catalogue'
import { siOccurrences, selectSi } from '@han-compose/composer/si-occurrences'
import { siFamily } from '@han-compose/composer/si-catalogue'
import { suiOccurrences, selectSui } from '@han-compose/composer/sui-occurrences'
import { suiFamily } from '@han-compose/composer/sui-catalogue'
import silkBottomIcons from './silk-bottom-icons.json' with { type: 'json' }
import suiIcons from './sui-icons.json' with { type: 'json' }
import shiTopIcons from './shi-top-icons.json' with { type: 'json' }
import yiTopIcons from './yi-top-icons.json' with { type: 'json' }
import ucv408Icons from './ucv-408-icons.json' with { type: 'json' }
import youIcons from './you-icons.json' with { type: 'json' }
import zheHostsData from './zhe-hosts.json' with { type: 'json' }
import gaoHostsData from './gao-hosts.json' with { type: 'json' }
import gaoIcons from './gao-icons.json' with { type: 'json' }
import { rateFormsFor } from '@han-compose/composer/rate-forms'
import { fullFormFamilies } from '@han-compose/composer/full-forms'
import { assimilationEquivalents, assimilationFamiliesFor } from '@han-compose/composer/assimilation-forms'
import { compatibilityIdeograph, grassIVS, grassShape, partKey } from '@han-compose/composer/variants'
import { isNode, leaves, parse, partAt, replaceAt, write } from './ids.js'
import { marksOf, withoutMarks, withMarks } from './marks.js'
import { characterScript, partScript } from './scripts.js'
import { ABSORBED, crossedFamily } from './crossed.js'

const PLACE_NAMES = /** @type {Record<string, import('./positional.js').Place>} */ ({ L: 'left', R: 'right', T: 'top', B: 'bottom' })
const COMPATIBILITY = /[\uF900-\uFAFF\u{2F800}-\u{2FA1F}]/u

/** @type {readonly import('../adapter/types.js').VariationChoice[]} */
const GRASS_FORMS = [
  { id: 'connected', text: grassIVS.connected, glyph: '艹' },
  { id: 'split', text: grassIVS.split, glyph: '⺿' },
  { id: 'inward', text: grassIVS.inward, glyph: '⻀' },
]
/** @type {readonly import('../adapter/types.js').VariationChoice[]} */
const XIAO_FORMS = [
  { id: 'small', text: '小', glyph: '小', outline: silkBottomIcons.small },
  { id: 'straight', text: '𡭔', glyph: '𡭔', outline: silkBottomIcons.straight },
]
/** 夂, 夊, 攵, 文 and 攴; the hooked 夊 and 文 have no code point, so they show by outline alone.
 * @type {readonly import('../adapter/types.js').VariationChoice[]} */
/** The UCV entries listing each form of the families whose forms come from several.
 * @type {Record<string, string>} */
const FORM_ENTRIES = {
  夂: '92, 194', 夊: '92', 攵: '194, 405', 文: '194', 攴: '405',
  巳: '121, 123', 己: '120, 121, 122', 已: '122', 㔾: '120, 123',
}
const SUI_FORMS = suiFamily.forms.map(({ id, text }) => ({
  id, text, ...(FORM_ENTRIES[text] ? { ucv: FORM_ENTRIES[text] } : {}), ...(text.startsWith('&') ? {} : { glyph: text }), outline: /** @type {Record<string, { viewBox: string, d: string }>} */ (suiIcons)[id],
}))
/** @type {readonly import('../adapter/types.js').VariationChoice[]} */
const SHI_FORMS = [
  { id: 'dot', text: '&VR-793B-01;', outline: shiTopIcons.dot },
  { id: 'vertical', text: '&VR-793B-03;', outline: shiTopIcons.vertical },
  { id: 'bar', text: '&VR-793B-02;', outline: shiTopIcons.bar },
]
/** @type {readonly import('../adapter/types.js').VariationChoice[]} */
const YI_FORMS = [
  { id: 'dot', text: '&VR-8864-01;', outline: yiTopIcons.dot },
  { id: 'vertical', text: '&VR-8864-03;', outline: yiTopIcons.vertical },
  { id: 'bar', text: '&VR-8864-02;', outline: yiTopIcons.bar },
]
/** @type {Record<string, string>} */
const SHI_FORM_TEXT = {
  dot: '&VR-793B-01;',
  vertical: '&VR-793B-03;',
  bar: '&VR-793B-02;',
}
/** @type {Record<string, string>} */
const YI_FORM_TEXT = {
  dot: '&VR-8864-01;',
  vertical: '&VR-8864-03;',
  bar: '&VR-8864-02;',
}
/** @type {Record<string, { viewBox: string, d: string }>} */
const SHI_OUTLINES = {
  '&VR-793B-01;': shiTopIcons.dot,
  '&VR-793B-02;': shiTopIcons.bar,
  '&VR-793B-03;': shiTopIcons.vertical,
  '&VR-8864-01;': yiTopIcons.dot,
  '&VR-8864-02;': yiTopIcons.bar,
  '&VR-8864-03;': yiTopIcons.vertical,
}
const YOU_PLAIN = '又'
const YOU_HOOKED = '#(-㇝x1㇇)'
const YOU_HOOKED_ALIASES = new Set([YOU_HOOKED, '#(㇝㇇^,0x1)', '&X-01992;'])
/** @type {readonly import('../adapter/types.js').VariationChoice[]} */
const YOU_FORMS = [
  { id: 'plain', text: YOU_PLAIN, glyph: '又', outline: youIcons.plain },
  { id: 'hooked', text: YOU_HOOKED, outline: youIcons.hooked },
]
/** @type {Record<string, string>} */
const GRASS_FORM_TEXT = {
  connected: grassIVS.connected,
  split: grassIVS.split,
  inward: grassIVS.inward,
}
/** @type {Record<string, 'connected' | 'split' | 'inward'>} */
const GRASS_SHAPE_ID = { '艹': 'connected', '⺿': 'split', '⻀': 'inward' }

const ZHE_PLAIN = '者'
const ZHE_DOTTED = '者\u{E0101}'
/** @type {readonly import('../adapter/types.js').VariationChoice[]} */
const ZHE_FORMS = [
  { id: 'plain', text: ZHE_PLAIN, glyph: '者' },
  { id: 'dotted', text: ZHE_DOTTED, glyph: '者' },
]
/** @type {Record<string, 'plain' | 'dotted'>} */
const ZHE_LEAF_FORM = {
  '者': 'plain',
  '者\u{E0100}': 'plain',
  '者\u{E0102}': 'plain',
  '者': 'plain',
  '者': 'dotted',
  '\u{2F97A}': 'dotted',
  '者\u{E0101}': 'dotted',
  '者\u{E0103}': 'dotted',
}
/** @type {Record<string, string>} */
const ZHE_HOSTS = zheHostsData.descriptions
const ZHE_PLAIN_NODES = new Set(['⿱耂日'])
const ZHE_DOTTED_NODES = new Set(['⿻者丶', '⿱⿸耂丶日', '⿻⿱耂日丶'])

/** 告 with its stem on the bar, clear of 口 or joined to it, and with 龴 for 口. UCV 70 lists all but the joined one.
 * @type {readonly import('../adapter/types.js').VariationChoice[]} */
export const GAO_FORMS = [
  { id: 'plain', text: '&VR-544A-01;', ucv: '70', outline: gaoIcons.plain },
  { id: 'gap', text: '&VR-544A-02;', ucv: '70', outline: gaoIcons.gap },
  { id: 'joined', text: '&VR-544A-03;', outline: gaoIcons.joined },
  { id: 'u9fb4', text: '⿱𠂒龴', ucv: '70', outline: gaoIcons.u9fb4 },
]
/** @type {Record<string, string>} */
const GAO_HOSTS = gaoHostsData.descriptions

/** Normalize a standardized variation sequence to its compatibility ideograph when present.
 * @param {string} leaf */
const hostKey = leaf => compatibilityIdeograph(leaf) ?? leaf

/** Walk `part` (and any encoded `者`/`者` host characters) and find every `者`/`者` site.
 * @param {import('./ids.js').Part | undefined} part
 * @returns {{ path: number[], form: 'plain' | 'dotted' }[]} */
export function zheOccurrences(part) {
  if (part == null) return []
  /** @type {{ path: number[], form: 'plain' | 'dotted' }[]} */
  const sites = []
  /** @param {import('./ids.js').Part | null} node @param {number[]} path @param {number} depth */
  const walk = (node, path, depth) => {
    if (node == null || depth > 8) return
    if (typeof node === 'string') {
      const base = /** @type {string} */ (withoutMarks(node))
      const key = hostKey(base)
      const direct = ZHE_LEAF_FORM[key]
      if (direct) {
        sites.push({ path, form: direct })
        return
      }
      const expanded = Object.hasOwn(ZHE_HOSTS, key) ? ZHE_HOSTS[key] : null
      if (expanded) {
        const sub = parse(expanded, { open: true }).tree
        if (sub != null) walk(sub, path, depth + 1)
      }
      return
    }
    if (isNode(node)) {
      const text = write(withoutMarks(node))
      if (ZHE_PLAIN_NODES.has(text)) {
        sites.push({ path, form: 'plain' })
        return
      }
      if (ZHE_DOTTED_NODES.has(text)) {
        sites.push({ path, form: 'dotted' })
        return
      }
      for (let i = 0; i < node.parts.length; i++) {
        walk(node.parts[i], [...path, i], depth)
      }
    }
  }
  walk(part, [], 0)
  return sites
}

/** The description `hosts` gives a character, a compatibility ideograph taking its unified character's
 * where it has none of its own.
 * @param {Record<string, string>} hosts @param {string} key @returns {string | null} */
function hostDescription(hosts, key) {
  for (const char of [key, key.normalize('NFC')]) if (Object.hasOwn(hosts, char)) return hosts[char]
  return null
}

/** Replace the component at `path` inside `node`, expanding the characters `hosts` describes along `path` as needed.
 * @param {import('./ids.js').Part} node @param {readonly number[]} path @param {import('./ids.js').Part} target
 * @param {Record<string, string>} hosts
 * @returns {import('./ids.js').Part | null} */
function replaceInHost(node, path, target, hosts) {
  const marks = marksOf(node)
  const clean = withoutMarks(node)
  if (!path.length) {
    if (typeof clean === 'string') {
      const key = hostKey(clean)
      const described = hostDescription(hosts, key)
      if (described) {
        const sub = parse(described, { open: true }).tree
        if (sub == null) return null
        const replaced = replaceInHost(sub, [], target, hosts)
        return replaced == null ? null : withMarks(replaced, marks)
      }
    }
    return withMarks(target, marks)
  }
  if (typeof clean === 'string') {
    const key = hostKey(clean)
    const expanded = hostDescription(hosts, key)
    if (!expanded) return null
    const sub = parse(expanded, { open: true }).tree
    if (sub == null) return null
    const replaced = replaceInHost(sub, path, target, hosts)
    return replaced == null ? null : withMarks(replaced, marks)
  }
  if (!isNode(clean)) return null
  const [head, ...rest] = path
  const child = clean.parts[head]
  if (child == null) return null
  const nextChild = replaceInHost(child, rest, target, hosts)
  if (nextChild == null) return null
  const parts = [...clean.parts]
  parts[head] = nextChild
  return withMarks({ ...clean, parts }, marks)
}

/** The UCV entries whose shapes each family offers itself.
 * @type {Record<string, readonly string[]>} */
const FAMILY_ENTRIES = {
  silk: ['46'], yao: ['129'], si: ['120', '121', '122', '123'], sui: ['92', '194', '405'], zhe: ['241'], gao: ['70'], grass: ['152'],
}

/** The UCV entries whose shapes `families` offer place by place, so a list beside them leaves those entries out.
 * @param {readonly import('../adapter/types.js').VariationFamily[]} families @returns {Set<string>} */
export function coveredEntries(families) {
  return new Set(families.flatMap(family => FAMILY_ENTRIES[family.occurrence?.kind ?? ''] ?? []))
}

/** Outline of a 告 whose stem is named (`&VR-544A-02;`), or null for any other part.
 * @param {string | null | undefined} part */
export function gaoOutline(part) {
  const base = typeof part === 'string' ? withoutMarks(part) : null
  return GAO_FORMS.find(form => form.text === base)?.outline ?? null
}

/** Walk `part`, and the characters written with 告, for every 告, 吿 and named stem. `form` is the
 * named stem, null for 告 and `encoded` for 吿, whose stem each face draws its own way.
 * @param {import('./ids.js').Part | undefined} part
 * @returns {{ path: number[], form: string | null }[]} */
export function gaoOccurrences(part) {
  /** @type {{ path: number[], form: string | null }[]} */
  const sites = []
  /** @param {import('./ids.js').Part | null | undefined} node @param {number[]} path */
  const walk = (node, path) => {
    if (node == null) return
    const named = GAO_FORMS.find(form => form.text === write(/** @type {import('./ids.js').Part} */ (withoutMarks(node))))
    if (named) {
      sites.push({ path, form: named.id })
      return
    }
    if (isNode(node)) {
      node.parts.forEach((child, i) => walk(child, [...path, i]))
      return
    }
    const key = hostKey(/** @type {string} */ (withoutMarks(node)))
    if (key === '告') sites.push({ path, form: null })
    else if (key === '吿') sites.push({ path, form: 'encoded' })
    else {
      const described = hostDescription(GAO_HOSTS, key)
      if (described) walk(parse(described).tree, path)
    }
  }
  walk(part, [])
  return sites
}

/** Identify a grass-head leaf (`艹`/`⺿`/`⻀`/`艹`/`艹`/`卝`/IVS/SVS) by its shape id.
 * @param {string} leaf @returns {'connected' | 'split' | 'inward' | null} */
function grassLeafForm(leaf) {
  const base = /** @type {string} */ (withoutMarks(leaf))
  const shape = grassShape(base) ?? grassShape(partKey(base))
  return shape ? GRASS_SHAPE_ID[shape] ?? null : null
}

/** Walk `part` and find every grass-head site (leaf or top-position `⿰十十`).
 * @param {import('./ids.js').Part | undefined} part
 * @param {import('./positional.js').Place | null | undefined} [place]
 * @returns {{ path: number[], form: 'connected' | 'split' | 'inward' }[]} */
export function grassOccurrences(part, place) {
  if (part == null) return []
  /** @type {{ path: number[], form: 'connected' | 'split' | 'inward' }[]} */
  const sites = []
  /** @param {import('./ids.js').Part | null} node @param {number[]} path @param {boolean} atTop */
  const walk = (node, path, atTop) => {
    if (node == null) return
    if (typeof node === 'string') {
      const form = grassLeafForm(node)
      if (form) sites.push({ path, form })
      return
    }
    if (isNode(node)) {
      if (atTop && write(withoutMarks(node)) === '⿰十十') {
        sites.push({ path, form: 'split' })
        return
      }
      const topChild = node.op === '⿱' || node.op === '⿳'
      for (let i = 0; i < node.parts.length; i++) {
        walk(node.parts[i], [...path, i], topChild && i === 0)
      }
    }
  }
  walk(part, [], place === 'top')
  return sites
}

/** Walk `part` and find every hooked `小` or hookless `𡭔` leaf occurrence.
 * @param {import('./ids.js').Part | undefined} part
 * @returns {{ path: number[], form: 'small' | 'straight' }[]} */
export function xiaoOccurrences(part) {
  if (part == null) return []
  /** @type {{ path: number[], form: 'small' | 'straight' }[]} */
  const sites = []
  /** @param {import('./ids.js').Part | null} node @param {number[]} path */
  const walk = (node, path) => {
    if (node == null) return
    if (typeof node === 'string') {
      const base = /** @type {string} */ (withoutMarks(node))
      if (base === '小') sites.push({ path, form: 'small' })
      else if (base === '𡭔') sites.push({ path, form: 'straight' })
      return
    }
    if (isNode(node)) {
      for (let i = 0; i < node.parts.length; i++) walk(node.parts[i], [...path, i])
    }
  }
  walk(part, [])
  return sites
}

/** The outline shown for hooked 夊 or 文 until the face's own drawing loads.
 * @param {string} part */
export function suiOutline(part) {
  const base = withoutMarks(part)
  return SUI_FORMS.find(form => !form.glyph && form.text === base)?.outline ?? null
}

/** Fallback SVG outline for a `礻` top-variant entity leaf, or null for any other part.
 * @param {string | null | undefined} part */
export function shiOutline(part) {
  if (typeof part !== 'string') return null
  const base = /** @type {string} */ (withoutMarks(part))
  return SHI_OUTLINES[base] ?? null
}

/** Walk `part` and find every `礻`/`⺭`/`衤` (or explicit `&VR-793B-01..03;`/`&VR-8864-01..03;` or IDS alias) occurrence.
 * @param {import('./ids.js').Part | undefined} part
 * @returns {{ path: number[], radical: '礻' | '衤', form: 'dot' | 'vertical' | 'bar' | null }[]} */
export function shiOccurrences(part) {
  if (part == null) return []
  /** @type {{ path: number[], radical: '礻' | '衤', form: 'dot' | 'vertical' | 'bar' | null }[]} */
  const sites = []
  /** @param {import('./ids.js').Part | null} node @param {number[]} path */
  const walk = (node, path) => {
    if (node == null) return
    if (typeof node === 'string') {
      const base = /** @type {string} */ (withoutMarks(node))
      if (base === '礻' || base === '⺭') sites.push({ path, radical: '礻', form: null })
      else if (base === '&VR-793B-01;') sites.push({ path, radical: '礻', form: 'dot' })
      else if (base === '&VR-793B-03;') sites.push({ path, radical: '礻', form: 'vertical' })
      else if (base === '&VR-793B-02;') sites.push({ path, radical: '礻', form: 'bar' })
      else if (base === '衤') sites.push({ path, radical: '衤', form: null })
      else if (base === '&VR-8864-01;') sites.push({ path, radical: '衤', form: 'dot' })
      else if (base === '&VR-8864-03;') sites.push({ path, radical: '衤', form: 'vertical' })
      else if (base === '&VR-8864-02;') sites.push({ path, radical: '衤', form: 'bar' })
      return
    }
    if (isNode(node)) {
      const text = write(withoutMarks(node))
      if (text === '⿱丶⿸㇇卜') {
        sites.push({ path, radical: '礻', form: 'dot' })
        return
      }
      if (text === '⿱丨⿸㇇卜') {
        sites.push({ path, radical: '礻', form: 'vertical' })
        return
      }
      if (text === '⿱一⿸㇇卜') {
        sites.push({ path, radical: '礻', form: 'bar' })
        return
      }
      for (let i = 0; i < node.parts.length; i++) walk(node.parts[i], [...path, i])
    }
  }
  walk(part, [])
  return sites
}

/** Fallback SVG outline for a hooked `又` chain/entity leaf, or null for any other part.
 * @param {string | null | undefined} part */
export function youOutline(part) {
  if (typeof part !== 'string') return null
  const base = /** @type {string} */ (withoutMarks(part))
  return YOU_HOOKED_ALIASES.has(base) ? youIcons.hooked : null
}

/** Walk `part` and find every plain `又` or hooked `#(-㇝x1㇇)` leaf occurrence.
 * @param {import('./ids.js').Part | undefined} part
 * @returns {{ path: number[], form: 'plain' | 'hooked' }[]} */
export function youOccurrences(part) {
  if (part == null) return []
  /** @type {{ path: number[], form: 'plain' | 'hooked' }[]} */
  const sites = []
  /** @param {import('./ids.js').Part | null} node @param {number[]} path */
  const walk = (node, path) => {
    if (node == null) return
    if (typeof node === 'string') {
      const base = /** @type {string} */ (withoutMarks(node))
      if (base === YOU_PLAIN) sites.push({ path, form: 'plain' })
      else if (YOU_HOOKED_ALIASES.has(base)) sites.push({ path, form: 'hooked' })
      return
    }
    if (isNode(node)) {
      for (let i = 0; i < node.parts.length; i++) walk(node.parts[i], [...path, i])
    }
  }
  walk(part, [])
  return sites
}

/** Whether `path` lies at or inside `prefix`.
 * @param {readonly number[]} path @param {readonly number[]} prefix */
const withinPath = (path, prefix) => prefix.length <= path.length && prefix.every((step, i) => path[i] === step)

/** Positional plain-character families indexed by `${place}\t${char}` for both the full component
 * and each positional form. Full-form entities (`&HC-...-full;`) and compatibility ideographs are
 * omitted so the picker writes plain characters (`𥫗` vs `竹`). */
const positionalIndex = (() => {
  /** @type {Map<string, import('../adapter/types.js').VariationFamily[]>} */
  const index = new Map()
  for (const family of fullFormFamilies) {
    const place = PLACE_NAMES[family.place]
    const component = family.subjects[0]
    if (!place || !component) continue
    const positionalForms = family.forms
      .filter(form => form.kind === 'character' && form.text !== component && !COMPATIBILITY.test(form.text))
      .map(form => form.text)
    if (!positionalForms.length) continue
    // Put 艹 before 䒑 when both are positional forms of 艸 on top.
    if (component === '艸' && positionalForms.includes('艹')) {
      positionalForms.sort((a, b) => (a === '艹' ? -1 : b === '艹' ? 1 : 0))
    }
    const members = [...positionalForms, component]
    /** @type {import('../adapter/types.js').VariationFamily} */
    const projected = {
      id: `position/${place}/${component}`,
      subjects: [component, ...positionalForms],
      forms: members.map(text => ({ id: text, text })),
    }
    for (const member of members) {
      const key = `${place}\t${member}`
      const list = index.get(key)
      if (list) list.push(projected)
      else index.set(key, [projected])
    }
  }
  return index
})()

/** Positional plain-character families for `part` standing at `place` (`top`/`bottom`/`left`/`right`).
 * @param {import('./ids.js').Part | undefined} part
 * @param {import('./positional.js').Place | null | undefined} place
 * @returns {readonly import('../adapter/types.js').VariationFamily[]} */
export function positionalFamiliesOfPart(part, place) {
  if (!place) return []
  const text = formSpelling(part)
  return text ? positionalIndex.get(`${place}\t${text}`) ?? [] : []
}

/** The selected component or subtree, without the marks on that position.
 * @param {import('./ids.js').Part | undefined} part */
export const formSpelling = part => part == null ? '' : write(withoutMarks(part))

/** The four reviewed 率 forms, in row order, for a host or its exact IDS.
 * @param {import('./ids.js').Part | undefined} part */
export const rateFormsOfPart = part => rateFormsFor(formSpelling(part))

/** Selectable catalogue families for a position. A caller's equivalent catalogue group takes
 * the place of the bundled four choices, so they appear once when the full registry is supplied.
 * When `context.place` is given, positional plain-character families (e.g. `𥫗` / `竹` on top) are included.
 * @param {import('./ids.js').Part | undefined} part
 * @param {import('../adapter/types.js').IdsAdapter['variationFamilies']} [lookup]
 * @param {{ place?: import('./positional.js').Place | null }} [context]
 * @returns {readonly import('../adapter/types.js').VariationFamily[]} */
export function variationFamiliesOfPart(part, lookup, context) {
  const text = formSpelling(part)
  if (!text) return []
  const groups = lookup?.(text).filter(family => !family.evidenceOnly && family.forms.length) ?? []
  const forms = rateFormsFor(text)
  const available = [...groups]
  if (forms.length) {
    const host = forms[0].host, id = 'rate/' + host
    const supplied = groups.some(group => group.id === id || (group.forms.length === forms.length &&
      forms.every(form => group.forms.some(option => option.text === form.text))))
    if (!supplied) available.unshift({ id, subjects: [host], forms })
  }
  for (const positional of positionalFamiliesOfPart(part, context?.place)) {
    if (!available.some(group => group.id === positional.id)) available.push(positional)
  }
  // Surface cross-script assimilation choices in the picker only for non-Han components so
  // ordinary Han radicals (亻, 丨, 卜, 丿) do not clutter pure-Han editing with kana/Latin options.
  // A crossed shape (㐅 乂 X ㄨ メ 〤) chooses from one family in place of its cross-script one.
  const crossed = crossedFamily.forms.some(form => form.text === text)
  for (const assimilation of assimilationFamiliesFor(text)) {
    if (crossed && ABSORBED.includes(assimilation.id)) continue
    if (assimilatedScript(text) !== 'han' && !available.some(group => group.id === assimilation.id)) available.push(assimilation)
  }
  if (crossed && !available.some(group => group.id === crossedFamily.id)) available.push(crossedFamily)
  const occurrences = yaoOccurrences(text)
  const yaoUcv = yaoFamily.related?.find(item => item.name === 'UCV')?.id
  const yaoForms = [...yaoFamily.forms, { id: 'u4e48', text: '么' }]
  const meSites = part != null
    ? leaves(withoutMarks(part)).filter(leaf => leaf.char === '么').map(leaf => ({ path: leaf.path, text: '么', form: 'u4e48' }))
    : []
  const allYaoSites = [...occurrences, ...meSites].sort((a, b) => {
    for (let i = 0; i < Math.min(a.path.length, b.path.length); i++) {
      if (a.path[i] !== b.path[i]) return a.path[i] - b.path[i]
    }
    return a.path.length - b.path.length
  })
  for (const [index, site] of allYaoSites.entries()) {
    if (!site.path.length && groups.some(group => group.id === yaoFamily.id)) {
      available.splice(available.findIndex(group => group.id === yaoFamily.id), 1)
    }
    available.push({
      id: yaoFamily.id + '@' + site.path.join('.'),
      label: yaoUcv ? `幺 · UCV ${yaoUcv}` : '幺',
      ...(yaoUcv ? { ucv: yaoUcv } : {}),
      subjects: yaoFamily.subjects, forms: yaoForms,
      occurrence: { kind: 'yao', path: site.path, form: site.form, index, count: allYaoSites.length },
    })
  }
  const silkSites = silkOccurrences(text)
  /** @type {Record<string, { viewBox: string, d: string }>} */
  const bottomIcons = silkBottomIcons
  const silkForms = silkBottomFamily.forms.map(form =>
    form.id in bottomIcons ? { ...form, outline: bottomIcons[form.id] } : form
  )
  for (const [index, site] of silkSites.entries()) {
    if (!site.path.length && groups.some(group => group.id === silkBottomFamily.id)) {
      available.splice(available.findIndex(group => group.id === silkBottomFamily.id), 1)
    }
    const subject = site.defaultBottom === '⿲丶丶丶' || site.defaultBottom === '{86}' ? '糹' : '糸'
    available.push({
      id: silkBottomFamily.id + '@' + site.path.join('.'), label: '小 · UCV 46', ucv: '46', subjects: [subject], forms: silkForms,
      occurrence: { kind: 'silk', path: site.path, form: site.form, index, count: silkSites.length },
    })
  }
  const xiaoSites = xiaoOccurrences(part).filter(site => !silkSites.some(silk => withinPath(site.path, silk.path)))
  for (const [index, site] of xiaoSites.entries()) {
    available.push({
      id: 'xiao/hook@' + site.path.join('.'),
      label: '小',
      subjects: ['小'],
      forms: XIAO_FORMS,
      occurrence: { kind: 'xiao', path: site.path, form: site.form, index, count: xiaoSites.length },
    })
  }
  const shiSites = shiOccurrences(part)
  for (const [index, site] of shiSites.entries()) {
    const isYi = site.radical === '衤'
    available.push({
      id: (isYi ? 'yi/top@' : 'shi/top@') + site.path.join('.'),
      label: site.radical,
      subjects: [site.radical],
      forms: isYi ? YI_FORMS : SHI_FORMS,
      occurrence: { kind: 'shi', path: site.path, form: site.form, index, count: shiSites.length },
    })
  }
  const youSites = youOccurrences(part)
  for (const [index, site] of youSites.entries()) {
    available.push({
      id: 'you/hook@' + site.path.join('.'),
      label: '又',
      subjects: ['又'],
      forms: YOU_FORMS,
      occurrence: { kind: 'you', path: site.path, form: site.form, index, count: youSites.length },
    })
  }
  const grassSites = grassOccurrences(part, context?.place)
  for (const [index, site] of grassSites.entries()) {
    if (!site.path.length) {
      const existingIdx = available.findIndex(group => group.id === 'UCV/152' || group.id === 'grass/head')
      if (existingIdx !== -1) available.splice(existingIdx, 1)
    }
    available.push({
      id: 'grass/head@' + site.path.join('.'),
      label: '艹 · UCV 152',
      ucv: '152',
      subjects: ['艹'],
      forms: GRASS_FORMS,
      occurrence: { kind: 'grass', path: site.path, form: site.form, index, count: grassSites.length },
    })
  }
  const zheSites = zheOccurrences(part)
  for (const [index, site] of zheSites.entries()) {
    if (!site.path.length) {
      const existingIdx = available.findIndex(group => group.id === 'UCV/241' || group.id === 'zhe/dot')
      if (existingIdx !== -1) available.splice(existingIdx, 1)
    }
    available.push({
      id: 'zhe/dot@' + site.path.join('.'),
      label: '者 · UCV 241',
      ucv: '241',
      subjects: ['者'],
      forms: ZHE_FORMS,
      occurrence: { kind: 'zhe', path: site.path, form: site.form, index, count: zheSites.length },
    })
  }
  const gaoSites = gaoOccurrences(part)
  for (const [index, site] of gaoSites.entries()) {
    available.push({
      id: 'gao/stem@' + site.path.join('.'),
      label: '告',
      subjects: ['告'],
      forms: GAO_FORMS,
      occurrence: { kind: 'gao', path: site.path, form: site.form, index, count: gaoSites.length },
    })
  }
  const siSites = siOccurrences(text)
  const siForms = siFamily.forms.map(form => ({ id: form.id, text: form.text, glyph: form.text }))
  for (const [index, site] of siSites.entries()) {
    if (!site.path.length && groups.some(group => group.id === siFamily.id)) {
      available.splice(available.findIndex(group => group.id === siFamily.id), 1)
    }
    available.push({
      id: siFamily.id + '@' + site.path.join('.'),
      label: '巳',
      subjects: siFamily.subjects,
      forms: siForms.map(form => ({ ...form, ucv: FORM_ENTRIES[form.text] })),
      occurrence: { kind: 'si', path: site.path, form: site.form, index, count: siSites.length },
    })
  }
  const suiSites = suiOccurrences(text)
  for (const [index, site] of suiSites.entries()) {
    if (!site.path.length && groups.some(group => group.id === suiFamily.id)) {
      available.splice(available.findIndex(group => group.id === suiFamily.id), 1)
    }
    available.push({
      id: suiFamily.id + '@' + site.path.join('.'),
      label: '夂',
      subjects: suiFamily.subjects,
      forms: SUI_FORMS,
      occurrence: { kind: 'sui', path: site.path, form: site.form, index, count: suiSites.length },
    })
  }
  // A supplied family is left out where one place's own forms include every one of its forms.
  const whole = available.filter(family => family.occurrence && !family.occurrence.path.length).map(family => new Set(family.forms.map(form => form.text)))
  return available.filter(family => family.occurrence || !whole.some(shown => family.forms.every(form => shown.has(form.text))))
}

/** Build the 2-button UCV 408 (工 / 工󠄁) variation family for a host whose UCV 408 occurrence writes `variantSpelling`.
 * @param {string} baseSpelling @param {string} variantSpelling
 * @returns {import('../adapter/types.js').VariationFamily} */
export function ucv408FamilyFor(baseSpelling, variantSpelling) {
  return {
    id: 'ucv-grid/408',
    label: '工 · UCV 408',
    ucv: '408',
    subjects: [baseSpelling],
    forms: [
      { id: 'u5de5', text: baseSpelling, glyph: '工', outline: ucv408Icons.u5de5 },
      { id: 'aj1-13763', text: variantSpelling, glyph: '&GW-aj1-13763;', outline: ucv408Icons['aj1-13763'] },
    ],
  }
}

/** Read a replacement for this position, carrying its marks onto the new part.
 * @param {import('./ids.js').Part | undefined} part @param {string} text */
export function readFormSpelling(part, text) {
  if (part == null || formSpelling(part) === text) return null
  const result = parse(text, { open: true })
  return result.problem || result.tree == null ? null : withMarks(result.tree, marksOf(part))
}

/** Apply a family choice at its addressed occurrence, retaining the marks on the surrounding part.
 * @param {import('./ids.js').Part | undefined} part
 * @param {import('../adapter/types.js').VariationFamily} family @param {string | null} form */
export function chooseVariation(part, family, form) {
  if (family.occurrence) {
    if (form === family.occurrence.form) return null
    if (family.occurrence.kind === 'grass') {
      const target = form === null ? '艹' : GRASS_FORM_TEXT[form]
      if (!target || part == null) return null
      if (!family.occurrence.path.length) {
        return formSpelling(part) === target ? null : withMarks(target, marksOf(part))
      }
      const clean = withoutMarks(part)
      const existing = partAt(clean, [...family.occurrence.path])
      const replacement = existing != null ? withMarks(target, marksOf(existing)) : target
      const updated = replaceAt(clean, [...family.occurrence.path], replacement)
      return updated == null ? null : withMarks(updated, marksOf(part))
    }
    if (family.occurrence.kind === 'zhe') {
      const target = form === 'dotted' ? ZHE_DOTTED : ZHE_PLAIN
      if (part == null) return null
      const updated = replaceInHost(part, family.occurrence.path, target, ZHE_HOSTS)
      return updated == null || formSpelling(updated) === formSpelling(part) ? null : updated
    }
    if (family.occurrence.kind === 'gao') {
      const target = form === null ? '告' : GAO_FORMS.find(choice => choice.id === form)?.text
      const written = target ? parse(target, { open: true }).tree : null
      return part == null || written == null ? null : replaceInHost(part, family.occurrence.path, written, GAO_HOSTS)
    }
    if (family.occurrence.kind === 'silk') {
      return readFormSpelling(part, selectSilkBottom(formSpelling(part), [...family.occurrence.path], form))
    }
    if (family.occurrence.kind === 'si') {
      const next = selectSi(formSpelling(part), [...family.occurrence.path], form)
      return next ? readFormSpelling(part, next) : null
    }
    if (family.occurrence.kind === 'sui') {
      const next = selectSui(formSpelling(part), [...family.occurrence.path], form)
      return next ? readFormSpelling(part, next) : null
    }
    if (family.occurrence.kind === 'xiao') {
      const target = form === 'straight' ? '𡭔' : '小'
      if (part == null) return null
      if (!family.occurrence.path.length) {
        return formSpelling(part) === target ? null : withMarks(target, marksOf(part))
      }
      const clean = withoutMarks(part)
      const existing = partAt(clean, [...family.occurrence.path])
      const replacement = existing != null ? withMarks(target, marksOf(existing)) : target
      const updated = replaceAt(clean, [...family.occurrence.path], replacement)
      return updated == null ? null : withMarks(updated, marksOf(part))
    }
    if (family.occurrence.kind === 'shi') {
      const isYi = family.subjects[0] === '衤'
      const target = form === null ? (isYi ? '衤' : '礻') : (isYi ? YI_FORM_TEXT[form] : SHI_FORM_TEXT[form])
      if (!target || part == null) return null
      if (!family.occurrence.path.length) {
        return formSpelling(part) === target ? null : withMarks(target, marksOf(part))
      }
      const clean = withoutMarks(part)
      const existing = partAt(clean, [...family.occurrence.path])
      const replacement = existing != null ? withMarks(target, marksOf(existing)) : target
      const updated = replaceAt(clean, [...family.occurrence.path], replacement)
      return updated == null ? null : withMarks(updated, marksOf(part))
    }
    if (family.occurrence.kind === 'you') {
      const target = form === 'hooked' ? YOU_HOOKED : YOU_PLAIN
      if (part == null) return null
      if (!family.occurrence.path.length) {
        return formSpelling(part) === target ? null : withMarks(target, marksOf(part))
      }
      const clean = withoutMarks(part)
      const existing = partAt(clean, [...family.occurrence.path])
      const replacement = existing != null ? withMarks(target, marksOf(existing)) : target
      const updated = replaceAt(clean, [...family.occurrence.path], replacement)
      return updated == null ? null : withMarks(updated, marksOf(part))
    }
    if (form === 'u4e48') {
      const expanded = selectYao(formSpelling(part), [...family.occurrence.path], family.occurrence.form === 'detached' ? 'folded' : 'detached')
      const tree = parse(expanded, { open: true }).tree
      const replaced = tree == null ? null : replaceAt(tree, [...family.occurrence.path], '么')
      return replaced == null || part == null ? null : withMarks(replaced, marksOf(part))
    }
    if (family.occurrence.form === 'u4e48') {
      const clean = part == null ? null : withoutMarks(part)
      const restored = clean == null ? null : replaceAt(clean, [...family.occurrence.path], '幺')
      if (restored == null) return null
      return readFormSpelling(part, selectYao(write(restored), [...family.occurrence.path], form))
    }
    return readFormSpelling(part, selectYao(formSpelling(part), [...family.occurrence.path], form))
  }
  const text = family.forms.find(choice => choice.id === form)?.text ?? (form == null ? family.subjects[0] : null)
  return text ? readFormSpelling(part, text) : null
}

/** The script an assimilation family files `text` under. Unicode's Script property counts the Suzhou
 * numerals (〡, 〸) as Han; the families tell them apart.
 * @param {string} text */
const assimilatedScript = text => assimilationFamiliesFor(text)[0]?.forms.find(form => form.text === text)?.traits.script ?? characterScript(text)

/**
 * Cross-script assimilated comparison sequences for `sequence` (e.g. `⿵門T` → `⿵門T`, `⿵門丅`, `⿵門丁`;
 * `⿰彳ヱ` → `⿰彳ヱ`, `⿰彳卫`; `⿰ト云` → `⿰ト云`, `⿰卜云`, `⿰丨云`), with the current sequence first.
 * Returns empty when no component belongs to an assimilation family.
 * @param {string | null | undefined} sequence
 * @param {number} [max]
 * @returns {{ sequence: string, script: string | null, current: boolean }[]}
 */
export function assimilationVariants(sequence, max = 6) {
  if (!sequence) return []
  const read = parse(sequence, { open: true })
  if (read.problem || read.tree == null || !isNode(read.tree)) return []
  const tree = read.tree
  const current = write(tree)
  const currentScript = partScript(current)
  // Gate the comparison strip to non-Han / mixed-script sequences so ordinary pure-Han characters
  // (e.g. 他, 中) do not show cross-script suggestions.
  if (currentScript === 'han' && !leaves(tree).some(leaf => leaf.char && assimilatedScript(leaf.char) === 'suzhou')) return []
  const sites = leaves(tree)
    .filter(leaf => leaf.char && assimilationEquivalents(leaf.char).length > 0)
    .map(leaf => ({ path: leaf.path, char: /** @type {string} */ (leaf.char), mates: assimilationEquivalents(/** @type {string} */ (leaf.char)) }))
  if (!sites.length) return []

  /** @type {{ sequence: string, script: string | null, current: boolean }[]} */
  const out = [{ sequence: current, script: currentScript, current: true }]
  const seen = new Set([current])

  /** @param {string} next */
  const push = next => {
    if (seen.has(next) || out.length >= max) return
    seen.add(next)
    out.push({ sequence: next, script: partScript(next), current: false })
  }

  for (const site of sites) {
    for (const mate of site.mates) {
      const next = replaceAt(tree, site.path, mate)
      if (next) push(write(next))
    }
  }
  // When two leaves both have assimilation families (e.g. ⿰亻ヱ), also include the paired swap (⿰イ卫).
  if (sites.length === 2 && out.length < max) {
    for (const mateA of sites[0].mates) {
      const first = replaceAt(tree, sites[0].path, mateA)
      if (!first) continue
      for (const mateB of sites[1].mates) {
        const both = replaceAt(first, sites[1].path, mateB)
        if (both) push(write(both))
      }
    }
  }
  return out.length > 1 ? out : []
}
