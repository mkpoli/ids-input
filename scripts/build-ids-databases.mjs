#!/usr/bin/env bun
// Rebuild demo/lib/ids-databases.json from local bundled sources (CHISE, BabelStone, yi-bai,
// ids-input custom tables, han-compose drawn overrides) plus four public external corpora
// (cjkvi-ids, hfhchan/ids, amake/cjk-decomp, MakeMeAHanzi).
//
// Usage:
//   bun scripts/build-ids-databases.mjs            # uses /tmp/ids-ext or cache/ids-ext if present
//   bun scripts/build-ids-databases.mjs --fetch    # downloads external corpora into cache/ids-ext

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

/** @param {...string} parts */
function findSibling(...parts) {
  for (const base of [resolve(ROOT, '..'), resolve(ROOT, '..', '..')]) {
    const p = join(base, ...parts)
    if (existsSync(p)) return p
  }
  return join(resolve(ROOT, '..'), ...parts)
}

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DO_FETCH = process.argv.includes('--fetch')
const EXT_DIR = existsSync('/tmp/ids-ext/cjkvi-ids.txt') && !DO_FETCH
  ? '/tmp/ids-ext'
  : join(ROOT, 'cache', 'ids-ext')

const EXT_URLS = {
  'cjkvi-ids.txt': 'https://raw.githubusercontent.com/cjkvi/cjkvi-ids/master/ids.txt',
  'hfhchan-ids.txt': 'https://github.com/hfhchan/ids/releases/download/v1.0.2/ids-20240112.txt',
  'cjk-decomp.txt': 'https://raw.githubusercontent.com/amake/cjk-decomp/master/cjk-decomp.txt',
  'makemeahanzi.txt': 'https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt',
}

const IDCS_12 = [...'⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻']
const IDCS_151 = [...'⿼⿽⿾⿿㇯']
const ALL_IDCS = new Set([...IDCS_12, ...IDCS_151])
/** @type {Record<string, number>} */
const IDC_ARITY = {
  '⿰': 2, '⿱': 2, '⿲': 3, '⿳': 3, '⿴': 2, '⿵': 2, '⿶': 2, '⿷': 2, '⿸': 2, '⿹': 2, '⿺': 2, '⿻': 2,
  '⿼': 2, '⿽': 2, '⿾': 1, '⿿': 1, '㇯': 2,
}

/** @type {Record<string, string>} */
const CJK_DECOMP_OP = {
  a: '⿰', d: '⿱', s: '⿴', st: '⿵', sb: '⿶', sl: '⿷',
  stl: '⿸', str: '⿹', sbl: '⿺', sbr: '⿽', sr: '⿼',
  w: '⿻', lock: '⿻', wt: '⿻', wb: '⿻', wl: '⿻', wr: '⿻',
  wtl: '⿻', wtr: '⿻', wbl: '⿻', wbr: '⿻', wa: '⿻', wd: '⿻',
  refh: '⿾', rot: '⿿',
}

/** @param {number} cp */
function blockName(cp) {
  if (cp >= 0x4E00 && cp <= 0x9FFF) return 'Basic'
  if (cp >= 0x3400 && cp <= 0x4DBF) return 'Ext-A'
  if (cp >= 0x20000 && cp <= 0x2A6DF) return 'Ext-B'
  if (cp >= 0x2A700 && cp <= 0x2B73F) return 'Ext-C'
  if (cp >= 0x2B740 && cp <= 0x2B81F) return 'Ext-D'
  if (cp >= 0x2B820 && cp <= 0x2CEAF) return 'Ext-E'
  if (cp >= 0x2CEB0 && cp <= 0x2EBEF) return 'Ext-F'
  if (cp >= 0x30000 && cp <= 0x3134F) return 'Ext-G'
  if (cp >= 0x31350 && cp <= 0x323AF) return 'Ext-H'
  if (cp >= 0x2EBF0 && cp <= 0x2EE5F) return 'Ext-I'
  if (cp >= 0x323B0 && cp <= 0x3347F) return 'Ext-J'
  if (cp >= 0xF900 && cp <= 0xFAFF) return 'Compat'
  if (cp >= 0x2F800 && cp <= 0x2FA1F) return 'Compat-Sup'
  if ((cp >= 0x2E80 && cp <= 0x2EFF) || (cp >= 0x2F00 && cp <= 0x2FDF)) return 'Radicals'
  if (cp >= 0x31C0 && cp <= 0x31EF) return 'Strokes'
  return 'Other'
}

/** @param {string} s */
function isSingleChar(s) {
  return [...s].length === 1
}

/** @param {string} s */
function tokenizeIds(s) {
  const tokens = []
  const chars = [...s]
  let i = 0
  while (i < chars.length) {
    const c = chars[i]
    if (c === '&') {
      let j = i + 1
      while (j < chars.length && chars[j] !== ';') j++
      if (j < chars.length) {
        tokens.push(chars.slice(i, j + 1).join(''))
        i = j + 1
        continue
      }
    } else if (c === '{') {
      let j = i + 1
      while (j < chars.length && chars[j] !== '}') j++
      if (j < chars.length) {
        tokens.push(chars.slice(i, j + 1).join(''))
        i = j + 1
        continue
      }
    } else if (c === '〾' || (c.codePointAt(0) ?? 0) < 128) {
      i++
      continue
    }
    tokens.push(c)
    i++
  }
  return tokens
}

/** @param {string} s */
function idsDepth(s) {
  const toks = tokenizeIds(s)
  if (!toks.length) return 0
  let idx = 0
  function parse() {
    if (idx >= toks.length) return 0
    const t = toks[idx++]
    const ar = IDC_ARITY[t]
    if (ar) {
      let d = 0
      for (let k = 0; k < ar; k++) d = Math.max(d, parse())
      return d + 1
    }
    return 0
  }
  return parse()
}

/** @param {string} s */
function topOp(s) {
  const toks = tokenizeIds(s)
  return toks.length && ALL_IDCS.has(toks[0]) ? toks[0] : 'ATOMIC'
}

/** @param {string} s */
function cleanLeaves(s) {
  const stripped = s.replace(/&[^;]+;/g, '').replace(/\{[^}]+\}/g, '')
  const out = new Set()
  for (const c of stripped) {
    if (!ALL_IDCS.has(c) && c !== '〾' && c !== '？' && (c.codePointAt(0) ?? 0) > 127) out.add(c)
  }
  return out
}

async function ensureExternal() {
  mkdirSync(EXT_DIR, { recursive: true })
  for (const [name, url] of Object.entries(EXT_URLS)) {
    const dest = join(EXT_DIR, name)
    if (!existsSync(dest) || DO_FETCH) {
      console.log(`fetching ${name}...`)
      const res = await fetch(url)
      if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`)
      writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
    }
  }
}

function loadChise() {
  /** @type {Map<string, string[]>} */
  const map = new Map()
  /** @type {Map<string, number>} */
  const entityNs = new Map()
  const tarPath = join(ROOT, 'data', 'ids-corpus-sources.tar.gz')
  const list = execFileSync('tar', ['-tzf', tarPath], { encoding: 'utf8' })
    .split('\n')
    .filter(f => f.startsWith('IDS-UCS-') && f.endsWith('.txt'))

  for (const entry of list) {
    const text = execFileSync('tar', ['-xOzf', tarPath, entry], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    for (const line of text.split('\n')) {
      if (!line || line.startsWith(';')) continue
      const parts = line.split('\t')
      if (parts.length < 3 || !isSingleChar(parts[1])) continue
      const ch = parts[1]
      const seqs = parts.slice(2).filter(s => s && !s.startsWith('@'))
      if (!seqs.length) continue
      map.set(ch, seqs)
      for (const s of seqs) {
        for (const m of s.matchAll(/&([A-Za-z0-9]+)-[^;]+;/g)) {
          entityNs.set(m[1], (entityNs.get(m[1]) ?? 0) + 1)
        }
      }
    }
  }

  // Non-UCS counts from sibling han2ids cache if available, else fallback to pinned counts
  /** @type {Record<string, number>} */
  let nonUcs = {
    'Daikanwa (Morohashi)': 50582,
    'HZK (Hanyu Da Zidian)': 41061,
    'CNS 11643': 19199,
    'CBETA': 13363,
    'Shuowen Jiguge': 11114,
    'JIS X 0208': 6398,
    'CDP (Academia Sinica)': 5371,
  }
  const chiseDir = findSibling('han2ids', 'cache', 'chise-ids')
  if (existsSync(chiseDir)) {
    /** @type {Record<string, number>} */
    const counts = {}
    for (const f of readdirSync(chiseDir)) {
      if (!f.startsWith('IDS-') || f.startsWith('IDS-UCS-') || !f.endsWith('.txt')) continue
      const cnt = readFileSync(join(chiseDir, f), 'utf8').split('\n').filter(l => l && !l.startsWith(';')).length
      const grp = f.startsWith('IDS-Daikanwa') ? 'Daikanwa (Morohashi)'
        : f.startsWith('IDS-HZK') ? 'HZK (Hanyu Da Zidian)'
        : f.startsWith('IDS-CNS') ? 'CNS 11643'
        : f.startsWith('IDS-CBETA') ? 'CBETA'
        : f.startsWith('IDS-CDP') ? 'CDP (Academia Sinica)'
        : f.startsWith('IDS-JIS') ? 'JIS X 0208'
        : f.startsWith('IDS-SW') ? 'Shuowen Jiguge'
        : f
      counts[grp] = (counts[grp] ?? 0) + cnt
    }
    if (Object.keys(counts).length) nonUcs = Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]))
  }
  return { map, entityNs, nonUcs }
}

function loadBabelStone() {
  /** @type {Map<string, string[]>} */
  const map = new Map()
  /** @type {Map<string, number>} */
  const regions = new Map()
  /** @type {Map<string, number>} */
  const braces = new Map()

  const raw = gunzipSync(readFileSync(join(ROOT, 'data', 'babelstone-ids.tsv.gz'))).toString('utf8')
  for (const line of raw.split('\n')) {
    const trimmed = line.replace(/\r$/, '').trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const parts = trimmed.split('\t')
    if (parts.length < 2 || !isSingleChar(parts[0])) continue
    const ch = parts[0]
    const seqs = []
    for (const token of parts[1].split(' ')) {
      if (!token || token.startsWith('*')) continue
      const m = token.match(/^(.+?)(?:\(([^)]*)\))?$/)
      const seq = m ? m[1] : token
      const reg = m ? (m[2] ?? '') : ''
      if (seq) seqs.push(seq)
      for (const r of reg) regions.set(r, (regions.get(r) ?? 0) + 1)
      for (const b of seq.matchAll(/\{(\d+)\}/g)) {
        braces.set(b[1], (braces.get(b[1]) ?? 0) + 1)
      }
    }
    if (seqs.length) map.set(ch, seqs)
  }
  return { map, regions, braces }
}

/** @param {string} path */
function loadYibaiFile(path) {
  /** @type {Map<string, string[]>} */
  const map = new Map()
  /** @type {Map<string, number>} */
  const regions = new Map()
  /** @type {Map<string, number>} */
  const extOps = new Map()
  const raw = readFileSync(path, 'utf8')
  for (const line of raw.split('\n')) {
    if (!line) continue
    const parts = line.replace(/\r$/, '').split('\t')
    if (!isSingleChar(parts[0])) continue
    const ch = parts[0]
    const seqs = []
    for (const col of parts.slice(1)) {
      for (const item of col.split(';')) {
        const m = item.match(/\(([^)]*)\)$/)
        if (m) {
          for (const tag of m[1].split(',')) {
            if (tag) regions.set(tag, (regions.get(tag) ?? 0) + 1)
          }
        }
        const core = item.replace(/\([^)]*\)$/, '').trim()
        if (core) {
          seqs.push(core)
          if (core.includes('#')) extOps.set('#(...) stroke/component', (extOps.get('#(...) stroke/component') ?? 0) + 1)
          if (core.includes('{')) extOps.set('{...} variant/group', (extOps.get('{...} variant/group') ?? 0) + 1)
        }
      }
    }
    if (seqs.length) map.set(ch, seqs)
  }
  return { map, regions, extOps }
}

function loadCjkvi() {
  /** @type {Map<string, string[]>} */
  const map = new Map()
  const raw = readFileSync(join(EXT_DIR, 'cjkvi-ids.txt'), 'utf8')
  for (const line of raw.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const parts = line.replace(/\r$/, '').split('\t')
    if (parts.length < 3 || !isSingleChar(parts[1])) continue
    const ch = parts[1]
    const cp = ch.codePointAt(0) ?? 0
    if (blockName(cp) === 'Other') continue
    const seqs = parts.slice(2).map(s => s.replace(/\[[^\]]*\]$/g, '').trim()).filter(Boolean)
    if (seqs.length) map.set(ch, seqs)
  }
  return map
}

function loadHfhchan() {
  /** @type {Map<string, string[]>} */
  const map = new Map()
  const raw = readFileSync(join(EXT_DIR, 'hfhchan-ids.txt'), 'utf8')
  for (const line of raw.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const parts = line.replace(/\r$/, '').split('\t')
    if (parts.length < 3 || !isSingleChar(parts[1])) continue
    const ch = parts[1]
    const seqs = parts.slice(2).map(s => s.replace(/\[[^\]]*\]$/g, '').trim()).filter(Boolean)
    if (seqs.length) map.set(ch, seqs)
  }
  return map
}

function loadCjkDecomp() {
  /** @type {Map<string, string[]>} */
  const map = new Map()
  const raw = readFileSync(join(EXT_DIR, 'cjk-decomp.txt'), 'utf8')
  for (const line of raw.split('\n')) {
    const trimmed = line.replace(/\r$/, '').trim()
    if (!trimmed || !trimmed.includes(':')) continue
    const idx = trimmed.indexOf(':')
    const ch = trimmed.slice(0, idx)
    if (!isSingleChar(ch)) continue
    const cp = ch.codePointAt(0) ?? 0
    if (blockName(cp) === 'Other') continue
    const expr = trimmed.slice(idx + 1)
    const m = expr.match(/^([a-z]+)(?:\/[a-z]+)?\((.*)\)$/)
    if (!m) continue
    const opCode = m[1]
    const args = m[2] ? m[2].split(',').map(a => a.trim()).filter(Boolean) : []
    if (opCode === 'c' || opCode === 'me' || !CJK_DECOMP_OP[opCode]) {
      map.set(ch, [ch])
    } else {
      let idc = CJK_DECOMP_OP[opCode]
      if (idc === '⿰' && args.length === 3) idc = '⿲'
      if (idc === '⿱' && args.length === 3) idc = '⿳'
      const leaves = args.map(a => /^\d+$/.test(a) ? `{${a}}` : a)
      map.set(ch, [idc + leaves.join('')])
    }
  }
  return map
}

function loadMakeMeAHanzi() {
  /** @type {Map<string, string[]>} */
  const map = new Map()
  const raw = readFileSync(join(EXT_DIR, 'makemeahanzi.txt'), 'utf8')
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    const obj = JSON.parse(line)
    if (!obj.character || !isSingleChar(obj.character) || !obj.decomposition) continue
    const seq = obj.decomposition === '？' ? obj.character : obj.decomposition
    map.set(obj.character, [seq])
  }
  return map
}

const KVG_SURROUND_TOP = new Set([...'冂門鬥𠘨冋冃月'])
const KVG_SURROUND_LEFT = new Set([...'匚匸'])
const KVG_SURROUND_TR = new Set([...'勹弋戈气习句勺'])
const KVG_SURROUND_BOT = new Set([...'凵凶'])

function loadKanjiVg() {
  /** @type {Map<string, string[]>} */
  const map = new Map()
  const kvgPath = [
    findSibling('han-compose', 'cache', 'fonts', 'kanjivg-20260714.xml.gz'),
    join(EXT_DIR, 'kanjivg.xml.gz'),
  ].find(p => existsSync(p))
  if (!kvgPath) return map

  const raw = gunzipSync(readFileSync(kvgPath)).toString('utf8')
  const kanjiRe = /<kanji id="kvg:kanji_([0-9a-fA-F]+)">([\s\S]*?)<\/kanji>/g
  let km
  while ((km = kanjiRe.exec(raw))) {
    const cp = parseInt(km[1], 16)
    if (blockName(cp) === 'Other') continue
    const ch = String.fromCodePoint(cp)
    const body = km[2]

    // Parse immediate <g> children under the root <g> of this <kanji>
    /** @type {{ el: string, pos: string, children: any[] }[]} */
    const stack = []
    let root = null
    const tagRe = /<(\/?)g\b([^>]*)>/g
    let tm
    while ((tm = tagRe.exec(body))) {
      const isClose = tm[1] === '/'
      if (isClose) {
        stack.pop()
      } else {
        const attrs = tm[2]
        const selfClose = attrs.endsWith('/')
        const el = attrs.match(/kvg:element="([^"]+)"/)?.[1] ?? ''
        const pos = attrs.match(/kvg:position="([^"]+)"/)?.[1] ?? ''
        const node = { el, pos, children: [] }
        if (!root) root = node
        else if (stack.length) stack[stack.length - 1].children.push(node)
        if (!selfClose) stack.push(node)
      }
    }
    if (!root) continue

    /** @param {{ el: string, pos: string, children: any[] }} n @returns {string} */
    function toIds(n) {
      const kids = n.children.filter(c => c.el || c.children.length)
      if (kids.length === 0) return n.el || ch
      if (kids.length === 1) return kids[0].el || toIds(kids[0])
      const positions = kids.map(c => c.pos)
      const parts = kids.map(c => c.el || toIds(c))
      if (positions.includes('tare') || positions.includes('tarec')) return '⿸' + parts.slice(0, 2).join('')
      if (positions.includes('nyo') || positions.includes('nyoc')) return '⿺' + parts.slice(0, 2).join('')
      if (positions.includes('kamae') || positions.includes('kamaec')) {
        const outer = parts[0]
        const op = KVG_SURROUND_TOP.has(outer) ? '⿵'
          : KVG_SURROUND_LEFT.has(outer) ? '⿷'
          : KVG_SURROUND_TR.has(outer) ? '⿹'
          : KVG_SURROUND_BOT.has(outer) ? '⿶'
          : '⿴'
        return op + parts.slice(0, 2).join('')
      }
      if (positions.some(p => p.startsWith('⿵'))) return '⿵' + parts.slice(0, 2).join('')
      if (positions.some(p => p.startsWith('⿶'))) return '⿶' + parts.slice(0, 2).join('')
      if (positions.includes('left') || positions.includes('right')) {
        if (parts.length === 3) return '⿲' + parts.join('')
        return '⿰' + parts.slice(0, 2).join('')
      }
      if (positions.includes('top') || positions.includes('bottom')) {
        if (parts.length === 3) return '⿳' + parts.join('')
        return '⿱' + parts.slice(0, 2).join('')
      }
      return '⿻' + parts.slice(0, 2).join('')
    }

    const topKids = root.children.filter(c => c.el || c.children.length)
    const seq = topKids.length >= 2 ? toIds(root) : ch
    map.set(ch, [seq])
  }
  return map
}

/**
 * Compute exact UPGMA (average-linkage) hierarchical clustering on a distance matrix.
 * @param {string[]} labels
 * @param {number[][]} dist
 */
function computeUpgma(labels, dist) {
  /** @type {{ id: string, members: number[], height: number, left?: any, right?: any }[]} */
  let clusters = labels.map((label, i) => ({ id: label, members: [i], height: 0 }))
  while (clusters.length > 1) {
    let bestI = 0, bestJ = 1, bestD = Infinity
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        let sum = 0, cnt = 0
        for (const a of clusters[i].members) {
          for (const b of clusters[j].members) {
            sum += dist[a][b]
            cnt++
          }
        }
        const avg = sum / cnt
        if (avg < bestD) { bestD = avg; bestI = i; bestJ = j }
      }
    }
    const left = clusters[bestI], right = clusters[bestJ]
    const merged = {
      id: `${left.id}+${right.id}`,
      members: [...left.members, ...right.members],
      height: Number(bestD.toFixed(4)),
      left,
      right,
    }
    clusters = clusters.filter((_, k) => k !== bestI && k !== bestJ)
    clusters.push(merged)
  }
  return clusters[0]
}

await ensureExternal()

const chise = loadChise()
const babel = loadBabelStone()
const yibaiDir = findSibling('han-compose', 'cache', 'src-yibai')
const yb0 = loadYibaiFile(join(yibaiDir, 'ids_lv0.txt'))
const yb1 = loadYibaiFile(join(yibaiDir, 'ids_lv1.txt'))
const yb2 = loadYibaiFile(join(yibaiDir, 'ids_lv2.txt'))
const cjkvi = loadCjkvi()
const hfhchan = loadHfhchan()
const cjkDecomp = loadCjkDecomp()
const mmah = loadMakeMeAHanzi()
const kanjivg = loadKanjiVg()

/** @type {[string, Map<string, string[]>][]} */
const dbs = [
  ['CHISE-UCS', chise.map],
  ['BabelStone', babel.map],
  ['cjkvi-ids', cjkvi],
  ['hfhchan/ids', hfhchan],
  ['yibai-lv0', yb0.map],
  ['yibai-lv1', yb1.map],
  ['yibai-lv2', yb2.map],
  ['cjk-decomp', cjkDecomp],
  ['MakeMeAHanzi', mmah],
  ['KanjiVG', kanjivg],
]
const dbNames = dbs.map(([n]) => n)

const blocks = ['Basic', 'Ext-A', 'Ext-B', 'Ext-C', 'Ext-D', 'Ext-E', 'Ext-F', 'Ext-G', 'Ext-H', 'Ext-I', 'Ext-J', 'Compat', 'Compat-Sup', 'Radicals', 'Strokes', 'Other']
/** @type {Record<string, Record<string, number>>} */
const coverageBlocks = {}
for (const b of blocks) {
  /** @type {Record<string, number>} */
  const row = {}
  let any = false
  for (const [name, map] of dbs) {
    let cnt = 0
    for (const ch of map.keys()) {
      if (blockName(ch.codePointAt(0) ?? 0) === b) cnt++
    }
    row[name] = cnt
    if (cnt > 0) any = true
  }
  if (any) coverageBlocks[b] = row
}

// IDC counts per DB
/** @type {Record<string, Record<string, number>>} */
const idcCounts = {}
for (const [name, map] of dbs) {
  /** @type {Record<string, number>} */
  const counts = {}
  for (const seqs of map.values()) {
    const seen = new Set()
    for (const s of seqs) {
      for (const ch of s) {
        if (ALL_IDCS.has(ch) || ch === '〾') seen.add(ch)
      }
    }
    for (const ch of seen) counts[ch] = (counts[ch] ?? 0) + 1
  }
  idcCounts[name] = counts
}

// Shared count across the 5 full-range UCS DBs
const core5 = [chise.map, babel.map, yb0.map, yb1.map, yb2.map]
const sharedCore = [...babel.map.keys()].filter(ch => core5.every(m => m.has(ch)))

// Depth & multi-IDS distributions on each DB's full UCS set
/** @type {Record<string, Record<string, number>>} */
const depthDist = {}
/** @type {Record<string, Record<string, number>>} */
const multiDist = {}
for (const [name, map] of dbs) {
  /** @type {Record<string, number>} */
  const dd = {}
  /** @type {Record<string, number>} */
  const md = {}
  for (const seqs of map.values()) {
    const dp = Math.min(idsDepth(seqs[0]), 6)
    const dk = dp < 6 ? String(dp) : '6+'
    dd[dk] = (dd[dk] ?? 0) + 1
    const mc = seqs.length
    const mk = mc < 4 ? String(mc) : '4+'
    md[mk] = (md[mk] ?? 0) + 1
  }
  depthDist[name] = dd
  multiDist[name] = md
}

// Precompute primary topOp and cleanLeaves for fast 9x9 pairwise matrix
const preTop = dbs.map(([, m]) => {
  const r = new Map()
  for (const [ch, seqs] of m) r.set(ch, topOp(seqs[0]))
  return r
})
const preLeaves = dbs.map(([, m]) => {
  const r = new Map()
  for (const [ch, seqs] of m) r.set(ch, cleanLeaves(seqs[0]))
  return r
})

const N = dbs.length
const exactMat = Array.from({ length: N }, () => Array(N).fill(100))
const topOpMat = Array.from({ length: N }, () => Array(N).fill(100))
const jaccMat = Array.from({ length: N }, () => Array(N).fill(100))
const overlapMat = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (__, j) => (i === j ? dbs[i][1].size : 0)))

for (let i = 0; i < N; i++) {
  for (let j = i + 1; j < N; j++) {
    const m1 = dbs[i][1], m2 = dbs[j][1]
    const [small, big, idxS, idxB] = m1.size <= m2.size ? [m1, m2, i, j] : [m2, m1, j, i]
    let ov = 0, em = 0, tm = 0, jt = 0
    for (const [ch, seqsS] of small) {
      const seqsB = big.get(ch)
      if (!seqsB) continue
      ov++
      const setB = new Set(seqsB)
      if (seqsS.some(s => setB.has(s))) em++
      if (preTop[idxS].get(ch) === preTop[idxB].get(ch)) tm++
      const l1 = preLeaves[idxS].get(ch), l2 = preLeaves[idxB].get(ch)
      let inter = 0
      for (const x of l1) if (l2.has(x)) inter++
      const uni = l1.size + l2.size - inter
      jt += uni ? inter / uni : 1
    }
    const ev = Number((100 * em / ov).toFixed(2))
    const tv = Number((100 * tm / ov).toFixed(2))
    const jv = Number((100 * jt / ov).toFixed(2))
    exactMat[i][j] = exactMat[j][i] = ev
    topOpMat[i][j] = topOpMat[j][i] = tv
    jaccMat[i][j] = jaccMat[j][i] = jv
    overlapMat[i][j] = overlapMat[j][i] = ov
  }
}

const distMat = jaccMat.map(row => row.map(v => Number((1 - v / 100).toFixed(4))))
const upgmaTree = computeUpgma(dbNames, distMat)

// CHISE vs BabelStone disagreement taxonomy
/** @type {Record<string, number>} */
const disagreeCats = {}
for (const ch of sharedCore) {
  const cSeqs = chise.map.get(ch) ?? [], bSeqs = babel.map.get(ch) ?? []
  const bSet = new Set(bSeqs)
  let cat = 'Same top-level IDC, different leaves/depth'
  if (cSeqs.some(s => bSet.has(s))) cat = 'Exact match'
  else if (cSeqs.some(s => s.includes('&')) || bSeqs.some(s => s.includes('{'))) cat = 'Unencoded / entity notation'
  else {
    const tC = topOp(cSeqs[0]), tB = topOp(bSeqs[0])
    if (tC !== tB) {
      if (tC === 'ATOMIC' || tB === 'ATOMIC') cat = 'Atomic vs decomposed'
      else if ((['⿲', '⿳'].includes(tC) && ['⿰', '⿱'].includes(tB)) || (['⿲', '⿳'].includes(tB) && ['⿰', '⿱'].includes(tC))) cat = 'Ternary vs nested binary'
      else if (IDCS_151.some(op => (cSeqs[0] + bSeqs[0]).includes(op))) cat = 'Unicode 15.1 IDC adoption'
      else cat = 'Different top-level IDC'
    }
  }
  disagreeCats[cat] = (disagreeCats[cat] ?? 0) + 1
}

// Local custom layers
const hcDrawnPath = findSibling('han-compose', 'data', 'vocab', 'han-ids-drawn.tsv')
const hcDrawn = existsSync(hcDrawnPath)
  ? readFileSync(hcDrawnPath, 'utf8').split('\n')
      .filter(l => l.trim() && !l.startsWith('#') && !l.startsWith('char\t'))
      .map(l => {
        const p = l.replace(/\r$/, '').split('\t')
        return { char: p[0], drawn: p[1], source: p[2], note: p[3] ?? '' }
      })
  : []

const iiCustomCnt = new Set(
  readFileSync(join(ROOT, 'data', 'custom-ids.tsv'), 'utf8').split('\n')
    .filter(l => l.trim() && !l.startsWith('#'))
    .map(l => l.split('\t')[0])
).size
const iiGlyphCnt = readFileSync(join(ROOT, 'data', 'glyph-ids.tsv'), 'utf8').split('\n')
  .filter(l => l.trim() && !l.startsWith('#')).length

const WANTED = [
  ['一', 'Atomic vs stroke'],
  ['七', 'Stroke-level vs regional'],
  ['丘', 'Stroke-level vs component'],
  ['王', 'Productive component atomicity'],
  ['三', 'Multi-decomposition / associativity'],
  ['仭', 'Regional variant (G vs J)'],
  ['亮', 'Regional split & depth'],
  ['窓', 'Drawn geometry vs IDS'],
  ['承', 'Complex overlap / drawn override'],
  ['実', 'Component variant (𡗗 vs 一夫)'],
  ['為', 'Unencoded component / entity'],
  ['兼', 'Overlay / stroke crossing'],
  ['肅', 'Complex nested symmetry'],
  ['鬱', 'High-depth ideograph'],
  ['龜', 'Unencoded / entity-heavy'],
  ['龍', 'Complex regional / radical'],
  ['飛', 'Unicode 15.1 surround'],
  ['北', 'Unicode 15.1 reflection ⿾'],
  ['幻', 'Unicode 15.1 rotation ⿿'],
  ['乒', 'Unicode 15.1 subtraction ㇯'],
  ['乓', 'Unicode 15.1 subtraction ㇯'],
  ['戊', 'Subtraction vs enclosure'],
  ['㞙', 'Drawn geometry override'],
  ['丐', 'Stroke-by-stroke vs atomic'],
]

const examples = WANTED.map(([ch, category]) => ({
  char: ch,
  cp: `U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`,
  block: blockName(ch.codePointAt(0) ?? 0),
  category,
  chise: chise.map.get(ch) ?? [],
  babelstone: babel.map.get(ch) ?? [],
  cjkvi: cjkvi.get(ch) ?? [],
  hfhchan: hfhchan.get(ch) ?? [],
  yibai_lv0: yb0.map.get(ch) ?? [],
  yibai_lv1: yb1.map.get(ch) ?? [],
  yibai_lv2: yb2.map.get(ch) ?? [],
  cjk_decomp: cjkDecomp.get(ch) ?? [],
  makemeahanzi: mmah.get(ch) ?? [],
  kanjivg: kanjivg.get(ch) ?? [],
}))

const topEntries = (/** @type {Map<string, number>} */ m, n = 15) =>
  Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n))

const payload = {
  shared_count: sharedCore.length,
  db_names: dbNames,
  totals: Object.fromEntries(dbs.map(([n, m]) => [n, m.size])),
  coverage_blocks: coverageBlocks,
  chise_nonucs: chise.nonUcs,
  chise_entity_ns: topEntries(chise.entityNs, 12),
  babel_regions: topEntries(babel.regions, 20),
  babel_brace_unique: babel.braces.size,
  yibai_lv1_regions: topEntries(yb1.regions, 15),
  yibai_lv1_ext: Object.fromEntries(yb1.extOps),
  han_compose_drawn: hcDrawn,
  ids_input_custom: { x_components: iiCustomCnt, glyph_ids: iiGlyphCnt, overwrites: 2 },
  idc_counts: idcCounts,
  depth_dist: depthDist,
  multi_dist: multiDist,
  disagree_chise_babel: Object.fromEntries(Object.entries(disagreeCats).sort((a, b) => b[1] - a[1])),
  matrices: { exact: exactMat, top_op: topOpMat, leaf_jaccard: jaccMat, overlap: overlapMat },
  upgma_tree: upgmaTree,
  examples,
}

const outPath = join(ROOT, 'demo', 'lib', 'ids-databases.json')
const jsonText = JSON.stringify(payload, null, 2) + '\n'
writeFileSync(outPath, jsonText, 'utf8')
const surveyDir = join(ROOT, 'data', 'open-survey')
mkdirSync(surveyDir, { recursive: true })
const buf = Buffer.from(jsonText, 'utf8')
const surveyManifest = {
  format: 'ids-input/ids-databases-survey',
  version: 1,
  counts: { corpora: dbNames.length, sharedCore: sharedCore.length, examples: examples.length },
  corpora: dbNames,
  licence: {
    note: 'Aggregate statistics, similarity matrices and UPGMA clustering derived from public IDS and decomposition corpora; individual example sequences retain their upstream terms (GPL-2.0, Public Domain, MIT, CC BY-SA 3.0).',
  },
  files: [
    { name: 'ids-databases.json', bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), type: 'application/json' },
  ],
}
writeFileSync(join(surveyDir, 'manifest.json'), JSON.stringify(surveyManifest, null, 2) + '\n', 'utf8')
console.log(`wrote ${outPath} (${dbNames.length} databases, ${sharedCore.length.toLocaleString()} core shared chars)`)
console.log('totals:', payload.totals)
