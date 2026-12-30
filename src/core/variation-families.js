// @ts-check
import { yaoOccurrences, selectYao } from '@han-compose/composer/yao-occurrences'
import { yaoFamily } from '@han-compose/composer/yao-catalogue'
import { silkOccurrences, selectSilkBottom } from '@han-compose/composer/silk-occurrences'
import { silkBottomFamily } from '@han-compose/composer/silk-catalogue'
import silkBottomIcons from './silk-bottom-icons.json' with { type: 'json' }
import ucv408Icons from './ucv-408-icons.json' with { type: 'json' }
import { rateFormsFor } from '@han-compose/composer/rate-forms'
import { fullFormFamilies } from '@han-compose/composer/full-forms'
import { assimilationEquivalents, assimilationFamiliesFor } from '@han-compose/composer/assimilation-forms'
import { isNode, leaves, parse, partAt, replaceAt, write } from './ids.js'
import { marksOf, withoutMarks, withMarks } from './marks.js'
import { variationBase } from './variation.js'
import { characterScript, partScript } from './scripts.js'
import { ABSORBED, crossedFamily } from './crossed.js'

const PLACE_NAMES = /** @type {Record<string, import('./positional.js').Place>} */ ({ L: 'left', R: 'right', T: 'top', B: 'bottom' })
const COMPATIBILITY = /[\uF900-\uFAFF\u{2F800}-\u{2FA1F}]/u
const HU_FORMS = /** @type {readonly import('../adapter/types.js').VariationChoice[]} */ ([
  { id: 'u6236', text: '戶', glyph: '戶' },
  { id: 'u6237', text: '户', glyph: '户' },
  { id: 'u6238', text: '戸', glyph: '戸' },
])
/** @type {Record<string, string>} */
const HU_ID_BY_CHAR = { '戶': 'u6236', '户': 'u6237', '戸': 'u6238' }
/** Verified pure-UCV-7 (戶/户/戸) native IVS mappings on Noto/AJ1 hosts (戸 horizontal ↔ 戶 slanted).
 * Hosts whose IVS also alters another component (遍 辶, 扇 羽, 戻/捩 大→犬, 扉 VS19 非) are omitted.
 * @type {Record<string, { plain: 'u6236' | 'u6237' | 'u6238', ivs: Partial<Record<'u6236' | 'u6237' | 'u6238', string>> }>} */
const UCV7_IVS = {
  '房': { plain: 'u6238', ivs: { u6236: '房\u{E0101}' } },
  '扁': { plain: 'u6236', ivs: { u6238: '扁\u{E0100}' } },
  '篇': { plain: 'u6236', ivs: { u6238: '篇\u{E0100}' } },
  '偏': { plain: 'u6238', ivs: { u6236: '偏\u{E0101}' } },
  '編': { plain: 'u6238', ivs: { u6236: '編\u{E0101}' } },
  '翩': { plain: 'u6238', ivs: { u6236: '翩\u{E0101}' } },
  '所': { plain: 'u6238', ivs: { u6236: '所\u{E0101}' } },
  '扉': { plain: 'u6238', ivs: { u6236: '扉\u{E0101}' } },
  '雇': { plain: 'u6238', ivs: { u6236: '雇\u{E0101}' } },
  '顧': { plain: 'u6238', ivs: { u6236: '顧\u{E0101}' } },
  '肩': { plain: 'u6238', ivs: { u6236: '肩\u{E0101}' } },
  '啓': { plain: 'u6238', ivs: { u6236: '啓\u{E0101}' } },
  '扈': { plain: 'u6238', ivs: { u6236: '扈\u{E0101}' } },
  '滬': { plain: 'u6238', ivs: { u6236: '滬\u{E0101}' } },
}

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
  const huSites = part != null
    ? leaves(withoutMarks(part)).flatMap(leaf => {
        const clean = leaf.char != null ? withoutMarks(leaf.char) : null
        return typeof clean === 'string' && Object.hasOwn(HU_ID_BY_CHAR, clean)
          ? [{ path: leaf.path, id: HU_ID_BY_CHAR[clean] }]
          : []
      })
    : []
  for (const [index, site] of huSites.entries()) {
    available.push({
      id: 'VR/6236@' + site.path.join('.'),
      label: '戶 · UCV 7',
      ucv: '7',
      subjects: ['戶', '户', '戸'],
      forms: HU_FORMS,
      occurrence: { kind: 'hu', path: site.path, form: site.id, index, count: huSites.length },
    })
  }
  return available
}

/** Build one or more 3-button UCV 7 (戶 / 户 / 戸) variation families for an encoded host whose UCV 7
 * occurrences supply `ucv7Forms` (splitting multi-occurrence hosts such as 𢨯 `⿰户户` into separate
 * occurrence grids instead of overwriting forms with the same glyph ID), merging any pure-UCV-7
 * native IVS sequences (e.g. `房󠄁` VS18, `扁󠄀` VS17) into the grid.
 * @param {string} baseSpelling
 * @param {readonly { write: string, glyph?: string }[]} ucv7Forms
 * @param {readonly string[]} [availableSequences]
 * @returns {{ families: import('../adapter/types.js').VariationFamily[], absorbed: Set<string> }} */
export function ucv7FamiliesFor(baseSpelling, ucv7Forms, availableSequences = []) {
  const base = variationBase(baseSpelling) ?? baseSpelling
  const ivsInfo = Object.hasOwn(UCV7_IVS, base) ? UCV7_IVS[base] : null
  if (!ucv7Forms.length && !ivsInfo) return { families: [], absorbed: new Set() }
  /** @type {Record<string, string>} */
  const charById = { u6236: '戶', u6237: '户', u6238: '戸' }
  const glyphCounts = new Map()
  for (const form of ucv7Forms) {
    if (form.glyph) glyphCounts.set(form.glyph, (glyphCounts.get(form.glyph) ?? 0) + 1)
  }
  const hasMultipleOccurrences = [...glyphCounts.values()].some(count => count > 1)
  /** @type {Map<string, Map<string, string>>} */
  const buckets = new Map()
  if (!hasMultipleOccurrences) {
    const byGlyph = new Map()
    for (const form of ucv7Forms) {
      if (form.glyph) byGlyph.set(form.glyph, form.write)
    }
    buckets.set('0', byGlyph)
  } else {
    for (const form of ucv7Forms) {
      if (!form.glyph) continue
      const targetChar = charById[form.glyph]
      const tree = parse(form.write, { open: true }).tree
      const match = tree != null && targetChar
        ? leaves(tree).find(leaf => leaf.char === targetChar)
        : null
      const slot = match && tree != null ? write(replaceAt(tree, match.path, '□') ?? tree) : form.write
      let byGlyph = buckets.get(slot)
      if (!byGlyph) { byGlyph = new Map(); buckets.set(slot, byGlyph) }
      byGlyph.set(form.glyph, form.write)
    }
  }
  const available = new Set(availableSequences)
  /** @type {Set<string>} */
  const absorbed = new Set()
  if (ivsInfo && buckets.size === 1) {
    const [byGlyph] = buckets.values()
    byGlyph.set(ivsInfo.plain, base)
    for (const [id, seq] of Object.entries(ivsInfo.ivs)) {
      if (seq && (!available.size || available.has(seq) || baseSpelling === seq)) {
        byGlyph.set(id, seq)
        absorbed.add(seq)
      }
    }
  }
  /** @type {import('../adapter/types.js').VariationFamily[]} */
  const families = []
  let index = 0
  for (const byGlyph of buckets.values()) {
    const forms = HU_FORMS.flatMap(choice => {
      const text = byGlyph.get(choice.id) ?? (ucv7Forms.length ? base : null)
      return text ? [{ id: choice.id, text, glyph: choice.glyph }] : []
    })
    if (forms.length >= 2) {
      families.push({
        id: buckets.size > 1 ? `ucv-grid/7@${index}` : 'ucv-grid/7',
        label: '戶 · UCV 7',
        ucv: '7',
        subjects: [base],
        forms,
      })
      index += 1
    }
  }
  return { families, absorbed }
}

/** Single-family wrapper over `ucv7FamiliesFor` for single-occurrence hosts.
 * @param {string} baseSpelling
 * @param {readonly { write: string, glyph?: string }[]} ucv7Forms
 * @param {readonly string[]} [availableSequences]
 * @returns {{ family: import('../adapter/types.js').VariationFamily, absorbed: Set<string> } | null} */
export function ucv7FamilyFor(baseSpelling, ucv7Forms, availableSequences = []) {
  const { families, absorbed } = ucv7FamiliesFor(baseSpelling, ucv7Forms, availableSequences)
  return families.length ? { family: families[0], absorbed } : null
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
    if (family.occurrence.kind === 'hu') {
      if (part == null) return null
      const nextChar = HU_FORMS.find(choice => choice.id === form)?.text ?? '戶'
      const cleanRoot = withoutMarks(part)
      const leaf = partAt(cleanRoot, [...family.occurrence.path])
      const nextLeaf = typeof leaf === 'string' ? withMarks(nextChar, marksOf(leaf)) : nextChar
      const replaced = replaceAt(cleanRoot, [...family.occurrence.path], nextLeaf)
      return replaced == null ? null : withMarks(replaced, marksOf(part))
    }
    if (family.occurrence.kind === 'silk') {
      return readFormSpelling(part, selectSilkBottom(formSpelling(part), [...family.occurrence.path], form))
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
