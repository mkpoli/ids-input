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

/** @type {Record<string, string>} */
const ucd = {}
/** @type {Record<string, string>} */
const positional = {}

for (const line of formsTsv.split('\n')) {
  if (!line || line.startsWith('#')) continue
  const [form, char, source, detail] = line.split('\t')
  if (!form || !char || form === 'form') continue
  if (source === 'unicode-ucd') {
    if (form.normalize('NFKC') !== char) ucd[form] = char
  } else if (source === 'cjkvi-variants') {
    const place = detail?.split(' ').at(-1)
    if (!place || !VALID_PLACES.has(place)) continue
    if (UNREAD_POSITIONAL.has(form) || COMPATIBILITY.test(form)) continue
    positional[`${place}\t${form}`] = char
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
    if (apart || ucvL1[ch]) continue
    ucvL1[ch] = head
  }
}

const payload = {
  sources: {
    componentForms: 'data/component-forms.tsv',
    ucv: `data/ucv.json (${ucvJson.version ?? 'unknown'})`,
  },
  ucd,
  positional,
  ucvL1,
}

const outPath = join(root, 'src/core/ids-levels-data.json')
writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n')
console.log(`Wrote ${outPath}: ucd=${Object.keys(ucd).length}, positional=${Object.keys(positional).length}, ucvL1=${Object.keys(ucvL1).length}`)
