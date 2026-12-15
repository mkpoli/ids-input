#!/usr/bin/env node
// Build src/core/ids-levels-data.json from data/component-forms.tsv and data/ucv.json.
// Produces three compact lookup tables for idsAtLevel / idsLevels:
//   - ucd: Unicode CJK Radicals Supplement / EquivalentUnifiedIdeograph folds (non-NFKC)
//   - positional: CJKVI positional radical variants by `${place}\t${form}` -> base character
//                 (skipping 䒑 per IRG UCV entry 23, and adding 辶 in lower-left ⿺)
//   - ucvL1: IRG UCV Level-1 single-character folds to lowest Unicode code point
//            (excluding any pair that appears together in `disunified`)
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const formsTsv = readFileSync(join(root, 'data/component-forms.tsv'), 'utf8')
const ucvJson = JSON.parse(readFileSync(join(root, 'data/ucv.json'), 'utf8'))

const COMPATIBILITY = /[\uF900-\uFAFF\u{2F800}-\u{2FA1F}]/u
const UNREAD_POSITIONAL = new Set(['䒑'])
const VALID_PLACES = new Set(['left', 'right', 'top', 'bottom'])

const KANGXI = /^[\u2F00-\u2FD5]$/u
/** @type {Record<string, string>} */
const ucd = {}
/** @type {Record<string, string>} */
const positional = {}
/** @type {Set<string>} */
const positionalForms = new Set()

for (const line of formsTsv.split('\n')) {
  if (!line || line.startsWith('#')) continue
  const [form, char, source, detail] = line.split('\t')
  if (!form || !char || form === 'form') continue
  if (source === 'unicode-ucd') {
    // Kangxi Radicals (U+2F00..U+2FD5) normalize via NFKC at runtime; emit every other UCD row
    // (including CJK Radicals Supplement characters like ⺟ and ⻳ whose NFKC also matches).
    if (!KANGXI.test(form)) ucd[form] = char
  } else if (source === 'cjkvi-variants') {
    const place = detail?.split(' ').at(-1)
    if (!place || !VALID_PLACES.has(place)) continue
    if (UNREAD_POSITIONAL.has(form) || COMPATIBILITY.test(form)) continue
    positional[`${place}\t${form}`] = char
    positionalForms.add(form)
  }
}
// 辶 stands both at left (⿰) and lower-left (⿺) for 辵.
if (positional['left\t辶']) positional['lowerLeft\t辶'] = positional['left\t辶']

const UNIFIED = /^\p{Unified_Ideograph}$/u
/** Prefer BMP Unified Ideographs (U+4E00..U+9FFF), then Ext. A, then supplementary planes,
 * preserving IRG UCV entry order within the same tier. */
function tierOf(ch) {
  const cp = ch.codePointAt(0) ?? 0
  if (cp >= 0x4E00 && cp <= 0x9FFF) return 0
  if (cp >= 0x3400 && cp <= 0x4DBF) return 1
  return 2
}

// Collect pairs explicitly separated by any NUCV (non-unifiable) entry so UCV L1 never folds them.
/** @type {Set<string>} */
const nucvPairs = new Set()
for (const entry of ucvJson.entries ?? []) {
  if (entry.kind !== 'not-unifiable') continue
  const chars = [...new Set(
    (entry.forms ?? [])
      .map(f => f.text)
      .filter(t => typeof t === 'string' && [...t].length === 1),
  )]
  for (let i = 0; i < chars.length; i++) {
    for (let j = i + 1; j < chars.length; j++) {
      nucvPairs.add(`${chars[i]}\t${chars[j]}`)
      nucvPairs.add(`${chars[j]}\t${chars[i]}`)
    }
  }
}

/** @type {Record<string, string>} */
const ucvL1 = {}
for (const entry of ucvJson.entries ?? []) {
  if (entry.kind !== 'unifiable' || entry.level !== 1) continue
  const chars = [...new Set(
    (entry.forms ?? [])
      .map(f => f.text)
      .filter(t => typeof t === 'string' && [...t].length === 1 && UNIFIED.test(t) && !COMPATIBILITY.test(t)),
  )]
  if (chars.length < 2) continue
  const ordered = chars.map((ch, idx) => ({ ch, idx, tier: tierOf(ch) }))
    .sort((a, b) => a.tier - b.tier || a.idx - b.idx)
    .map(item => item.ch)
  const head = ordered[0]
  for (const ch of ordered.slice(1)) {
    const apart = (entry.disunified ?? []).some(group => group.includes(head) && group.includes(ch))
    if (apart || nucvPairs.has(`${head}\t${ch}`) || positionalForms.has(ch) || ucvL1[ch]) continue
    ucvL1[ch] = head
  }
}

// Unicode 4.1 BMP-tail duplicate-encoded components whose canonical component in BabelStone
// and zi.tools is the earlier Extension A/B code point (identical structure, sound, and meaning).
/** @type {Record<string, string>} */
const duplicates = {
  '龺': '𠦝', // U+9FBA -> U+2099D (⿱十早)
  '龻': '䜌', // U+9FBB -> U+470C (⿲糹言糹)
}

const payload = {
  sources: {
    componentForms: 'data/component-forms.tsv',
    ucv: `data/ucv.json (${ucvJson.version ?? 'unknown'})`,
  },
  ucd,
  positional,
  duplicates,
  ucvL1,
}

const outPath = join(root, 'src/core/ids-levels-data.json')
writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n')
console.log(`Wrote ${outPath}: ucd=${Object.keys(ucd).length}, positional=${Object.keys(positional).length}, ucvL1=${Object.keys(ucvL1).length}`)
