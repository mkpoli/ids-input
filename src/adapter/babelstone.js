// @ts-check
// The default adapter: BabelStone IDS from a compact table, and the parts palette, read from URLs the
// host serves (all ship in this package's `data/`). Nothing is asked of a server beyond those files.
import { createRelationSearch } from './character-relations.js'
import { createCharacterInfo, componentExamples, mergeSources, openTangutSource } from './character-info.js'
import { sealTable, sealNames, sealForms, isSmallSeal } from './seal-data.js'
import { parseSealIdsTable } from './seal-ids.js'
import { createSealAssociations, sealAssociationNames } from './seal-associations.js'
import { hanToSealIds } from './seal-compose.js'
import { shuishuNames, shuishuSequences, shuishuTable } from './shuishu-data.js'
import { jurchenNames, jurchenSequences, jurchenTable } from './jurchen-data.js'
import { componentIndex } from './containing.js'
import { createSearch, readForms, readStructuralForms, turn } from '../core/search.js'
import { createNameSearch, readFolds, readNames } from '../core/names.js'
import { unicodeProperty } from '../core/unicode.js'
import { isComponent, isCustom, isSequence, keptTurn, parse, write } from '../core/ids.js'
import { isSupersededDescription } from '../core/ids-disambiguations.js'
import { reassociateTrees } from '../core/reassociate.js'
import { createCustomComponents } from '../core/custom-components.js'
import { formedText } from '../core/forms.js'
import { readPositionalForms } from '../core/positional.js'
import { createUcvIndex } from '../core/ucv.js'
import { chainCharacter as chainName, readChainEntries } from '../core/chain-entries.js'
import { readSketchTemplates } from '../core/sketch-data.js'
import { download } from '@han-compose/composer/retry'
import { readCorpus } from './corpus.js'

/**
 * @typedef {import('./types.js').IdsAdapter} IdsAdapter
 * @typedef {import('./types.js').PalettePart} PalettePart
 * @typedef {import('../core/decompose.js').Sequence} Sequence
 */

const REGIONS = /\(([^)]*)\)$/
/** A CJK or Tangut character, the characters a mixed query may name as components. */
const IDEOGRAPH = /[\p{Ideographic}\p{Radical}\u2E80-\u2FFF\u31C0-\u31EF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u{17000}-\u{18DFF}\u{20000}-\u{3FFFD}]/u
const KANA = /[\u3041-\u30FF\u31F0-\u31FF\uFF66-\uFF9F\u{1AFF0}-\u{1AFFF}\u{1B000}-\u{1B12F}\u{1B132}\u{1B150}-\u{1B152}\u{1B155}\u{1B164}-\u{1B168}]/u
/** The scripts a mixed query may name as components: ideographs, kana, Bopomofo and Shuishu. */
const SCRIPT = /[\p{Ideographic}\p{Radical}\u2E80-\u2FFF\u3041-\u30FF\u3100-\u312F\u31A0-\u31BF\u31C0-\u31EF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF66-\uFF9F\u{17000}-\u{18DFF}\u{1AFF0}-\u{1AFFF}\u{1B000}-\u{1B12F}\u{1B132}\u{1B150}-\u{1B152}\u{1B155}\u{1B164}-\u{1B168}\u{1B300}-\u{1B4E5}\u{1B500}-\u{1B52E}\u{20000}-\u{3FFFD}]/u

/**
 * The table `data/babelstone-ids.tsv.gz` holds, once decompressed: char → its descriptions with
 * their source regions. Lines starting with `#` are its header.
 * @param {string} text
 * @param {string} [source] The source the table's descriptions come from (`babelstone`, `zitools`,
 *   `project`). The text does not name it, so a table read without one carries no source.
 * @returns {Map<string, Sequence[]>}
 */
export function parseIdsTable(text, source) {
  /** @type {Map<string, Sequence[]>} */
  const table = new Map()
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const tab = line.indexOf('\t')
    if (tab < 0) continue
    table.set(line.slice(0, tab), line.slice(tab + 1).split(' ').filter(Boolean).map(written => {
      const match = REGIONS.exec(written)
      const read = match ? { text: written.slice(0, match.index), regions: match[1] } : { text: written, regions: '' }
      return source ? { ...read, sources: [source] } : read
    }))
  }
  return table
}

/** A description with `sources` added, once each, keeping the order they were first seen in.
 * @param {Sequence} row @param {string[] | undefined} sources */
const withSources = (row, sources) => {
  const next = [...(row.sources ?? [])]
  for (const source of sources ?? []) if (!next.includes(source)) next.push(source)
  return next.length === (row.sources ?? []).length ? row : { ...row, sources: next }
}

/** The adapter's methods that read the description tables. */
const TABLE_METHODS = ['table', 'characterInfo', 'structure', 'search', 'encoded', 'findByStructure', 'findByUnknownStructure', 'findByIds', 'findSimilar', 'findRecombined', 'containing', 'convertToSeal']

/** The Japanese-tagged description leads, as in the corpus (`scripts/build_ids_corpus.mjs`): the
 * face draws the Japanese positional forms, and a source's base-form row would otherwise come first.
 * A curated project row still leads every source.
 * @param {Sequence} row */
function rankOf(row) {
  return row.sources?.includes('project') ? -1 : (row.regions ?? '').includes('J') ? 0 : row.regions ? 1 : 2
}

/** @param {Sequence[]} rows */
function byRank(rows) {
  return rows.length > 1 ? [...rows].sort((a, b) => rankOf(a) - rankOf(b)) : rows
}

/** Combine descriptions, keeping each source's region tags and the sources that attest a description.
 * A description another source gives without a region tag is the same description, so only its
 * source is added; a distinct region tag stays a distinct row.
 * @param {Map<string, Sequence[]>} base @param {Map<string, Sequence[]>} extra */
export function mergeIdsTables(base, extra) {
  const merged = new Map(base)
  for (const [char, descriptions] of extra) {
    const rows = [...(merged.get(char) ?? [])]
    for (const item of descriptions) {
      const key = `${item.text}\0${item.regions ?? ''}`
      const same = rows.findIndex(row => `${row.text}\0${row.regions ?? ''}` === key)
      if (same >= 0) { rows[same] = withSources(rows[same], item.sources); continue }
      // An untagged duplicate attests the same description; a region tag stays that source's own.
      const attested = item.regions ? [] : rows.map((row, i) => row.text === item.text ? i : -1).filter(i => i >= 0)
      if (attested.length) { for (const i of attested) rows[i] = withSources(rows[i], item.sources); continue }
      rows.push(item)
    }
    if (rows.length) merged.set(char, rows)
  }
  return merged
}

/**
 * The layered descriptions a `layers` document holds, by character. A document without a
 * `characters` or `layers` object is empty; a description that does not parse is left out.
 * @param {string} text
 * @returns {Map<string, string>}
 */
export function parseLayers(text) {
  if (!text) return new Map()
  const doc = JSON.parse(text)
  const characters = doc?.characters ?? doc?.layers ?? {}
  return new Map(Object.entries(characters).filter(([, sequence]) => typeof sequence === 'string' && !parse(sequence).problem))
}

/**
 * The palette file's rows as objects. A part in one of the file's look-alike groups takes the
 * group's first member as its `group`.
 * @param {{ columns: string[], parts: unknown[][], lookalikes?: string[], named?: Record<string, string[]>, subtrees?: { encoded?: Record<string, string>, sourceAliases?: Record<string, string[]> } }} document
 * @returns {PalettePart[]}
 */
export const paletteRows = ({ columns, parts, lookalikes = [], named = {}, subtrees }) => {
  const lookalike = new Map(lookalikes.flatMap(members => [...members].map(member => [member, [...members][0]])))
  return parts.map(row => {
    const part = /** @type {PalettePart} */ (Object.fromEntries(columns.map((name, i) => [name, row[i]])))
    const group = lookalike.get(part.part)
    if (group) part.group = group
    const aliases = [...new Set([
      ...Object.entries(subtrees?.encoded ?? {}).filter(([, encoded]) => encoded === part.part).map(([ids]) => ids),
      ...(subtrees?.sourceAliases?.[part.part] ?? []),
    ])]
    if (aliases.length) part.aliases = aliases
    if (named[part.part]) part.names = named[part.part]
    return part
  })
}

/**
 * A response's text, gunzipped when it is a gzip file served as it is (as GitHub Pages serves a
 * `.gz`); a server that sent it with `Content-Encoding: gzip` has already decoded it.
 * @param {Response} response
 */
export async function readText(response) {
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes)
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

/** Components the forms table folds that the names keep apart. */
const SEPARATE = new Set(['斗', '鬥'])
// Contextual search substitutions do not make these independent characters
// palette variants (田/由/甲/申/电, 己/已/巳, 用/甩, 手/才, 刀/刁, 幺/乡).
const PALETTE_SEPARATE = new Set([...SEPARATE, ...'由甲申电甴己已巳甩才刁乡'])

/**
 * The table `data/ids-components.tsv` holds: each numbered component BabelStone writes out, with the
 * IDS fragment that writes it. Lines starting with `#` are its header.
 * @param {string} text
 * @returns {Map<number, string>}
 */
export function readNumberedComponents(text) {
  /** @type {Map<number, string>} */
  const parts = new Map()
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const [number, , written] = line.split('\t')
    const digits = /^\{(\d+)\}$/.exec(number ?? ''), fragment = written?.trim()
    if (digits && fragment) parts.set(Number(digits[1]), fragment)
  }
  return parts
}

/**
 * `table` with every numbered component the fragments write out replaced, and the alternatives that
 * then read alike kept once.
 * @param {Map<string, Sequence[]>} table
 * @param {Map<number, string>} parts
 * @returns {Map<string, Sequence[]>}
 */
export function expandNumberedComponents(table, parts) {
  if (!parts.size) return table
  /** @param {string} sequence @param {Set<number>} [seen] @returns {string} */
  const expand = (sequence, seen = new Set()) => sequence.replace(/\{(\d+)\}/g, (whole, digits) => {
    const number = Number(digits), fragment = parts.get(number)
    if (fragment === undefined || seen.has(number)) return whole
    return expand(fragment, new Set([...seen, number]))
  })
  return new Map([...table].map(([char, sequences]) => {
    /** @type {Sequence[]} */
    const out = []
    /** @type {Map<string, number>} */
    const seen = new Map()
    for (const { text, regions, sources } of sequences) {
      const written = expand(text), key = `${written}\t${regions}`
      const at = seen.get(key)
      if (at === undefined) { seen.set(key, out.length); out.push({ text: written, regions, sources }) }
      else out[at] = withSources(out[at], sources)
    }
    return [char, out]
  }))
}

/** @param {string} char */
const codePoint = char => `U+${/** @type {number} */ (char.codePointAt(0)).toString(16).toUpperCase().padStart(4, '0')}`

/**
 * An adapter over BabelStone IDS. `ids` is the URL of `data/babelstone-ids.tsv.gz` (or of the same
 * table uncompressed), `parts` of `data/ids-parts.json`; each is fetched once, when first needed.
 * `components` is the URL of `data/ids-components.tsv` (or `componentsText` its text), the numbered
 * components IDS.TXT note 6 names and the IDS fragments that write them out ({12}, the right of 龍,
 * as ⿷己三); a sequence naming one reads as the IDS it names. `zitools` is the URL of
 * `data/yi-bai-ids.tsv.gz`, the descriptions zi.tools publishes, and `project` of
 * `data/ids-project.tsv.gz`, this project's own descriptions for characters newer than BabelStone's.
 * `chise` is the URL of `data/ids-corpus.json.gz`, the merged catalogue in docs/ids-corpus.md; its
 * CHISE rows join the same table. Each description names the sources that give it, and duplicate
 * descriptions keep every source and region tag. `overwrite` is an optional table (or
 * `overwriteText` its text) of descriptions that draw as an encoded character's context-adapted
 * form, such as ⿰𦚏𳳳 as 龍; `overwrite(sequence)` returns that character. `table` and `palette` hand the data over directly instead. `forms` is the URL of
 * `data/component-forms.tsv` (or `formsText` its text), which the description search folds
 * components by and the component search opens the names of a component's other forms with.
 * `names` is the URL of `data/component-names.tsv` (or `namesText` its text), the names, words and
 * readings the component search knows (絞絲, ノ文, のぎ, 宝盖, water, shui, mizu); without it the
 * search still takes characters and code points. `characters` is the URL of
 * `data/character-vocabulary.tsv.gz` (or `charactersText` its text), the readings and meanings of
 * whole characters; with it a name also finds the characters it names, not only components.
 * `folds` is the URL of
 * `data/component-name-folds.tsv` (or `foldsText` its text), which folds Chinese scripts and
 * component forms together before a name is compared. `layers` (or `layersText`)
 * reads a table of descriptions computed from other characters, such as Tangut's largest character
 * split, and offers each where it differs from the character's own descriptions; a layer is marked
 * `derived` so a reader knows it is not a source record. What reads the description tables (`table`,
 * `structure`, `encoded`, `search`, `containing`, `characterInfo` and the `find` methods) is answered
 * by a Web Worker made by `worker` where there is one: it builds an adapter of its own over the same
 * files, with its own downloads, so the tables are parsed and indexed once and off the caller's
 * thread. Elsewhere, and for a host that passes its own `table` or `fetch`, neither of which a
 * worker can use, they are answered on the caller's thread, as they are once a worker could not
 * be built. `after` is a promise the description tables (`ids`, `zitools`, `chise`, `project`) and
 * the methods that read them wait for, for a page with something to show first; `characterInfo`
 * reads them for a component only and does not wait. The search index
 * is built in slices with `pause` awaited between them, a turn of the event loop unless one is
 * passed, so a thread with other callers answers them meanwhile. `smallSeal` adds the compiled CHISE Small Seal document to the
 * same table and palette; its modern correspondences supply search labels and character information.
 * `sketches` is the URL of `data/sketch-parts.json.gz` (or its decoded document), the prepared
 * glyph masks the Find tab's drawing search compares with; without it the tab builds them from
 * the page's fonts when it opens. `shuishu` adds the Shuishu characters and radicals to the
 * palette, and their names, readings and meanings to the search. `jurchen` adds the Jurchen
 * characters and radicals to the palette, and their readings and stroke codes to the search.
 * @param {{ ids?: string | URL, zitools?: string | URL, chise?: string | URL, project?: string | URL, components?: string | URL, componentsText?: string,
 *   overwrite?: string | URL, overwriteText?: string,
 *   parts?: string | URL, forms?: string | URL, formsText?: string, names?: string | URL, namesText?: string,
 *   folds?: string | URL, foldsText?: string, characters?: string | URL, charactersText?: string,
 *   chains?: string | URL,
 *   custom?: string | URL | import('../core/custom-components.js').CustomComponentsData,
 *   customOutlines?: string | URL | import('./types.js').CustomOutlinesData,
 *   variations?: string | URL | import('../core/ucv.js').UcvData,
 *   positional?: string | URL, positionalText?: string,
 *   characterInfo?: string | URL | import('./character-info.js').CharacterInfoData,
 *   layers?: string | URL, layersText?: string,

 *   table?: Map<string, Sequence[]>, palette?: PalettePart[], fetch?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
 *   smallSeal?: string | URL | import('./seal-data.js').SmallSealData,
 *   sealIds?: string | URL, sealIdsText?: string,
 *   sealAssociations?: string | URL | import('./seal-associations.js').SealAssociationsData,
 *   sketches?: string | URL | import('../core/sketch-data.js').SketchData,
 *   shuishu?: string | URL | import('./shuishu-data.js').ShuishuData,
 *   jurchen?: string | URL | import('./jurchen-data.js').JurchenData,
 *   worker?: (() => Worker) | null, after?: Promise<unknown>, pause?: () => Promise<void> }} options
 * @returns {IdsAdapter & { table: () => Promise<Map<string, Sequence[]>> }}
 */
export function babelStoneAdapter({ ids, zitools, chise, project, components, componentsText, overwrite, overwriteText, parts, forms, formsText, names, namesText, folds, foldsText, characters, charactersText, chains, custom, customOutlines, variations, positional, positionalText, characterInfo, layers, layersText, smallSeal, sealIds, sealIdsText, sealAssociations, sketches, shuishu, jurchen, table: given, palette: givenPalette, fetch: get = download, after, pause,

  worker = typeof Worker === 'undefined' || !ids ? null : () => new Worker(new URL('./table-worker.js', import.meta.url), { type: 'module' }) } = {}) {
  // A page with something to show first passes `after`: the description tables and the worker that
  // reads them wait for it, however it settles. Every other file loads when asked for.
  const held = after ? Promise.resolve(after).then(() => {}, () => {}) : null
  const tables = new Set([ids, zitools, chise, project, sealIds])
  /** @type {Promise<Map<string, Sequence[]>> | null} */
  let table = null
  /** Bumped whenever the search table is rebuilt with a fresh reading of the layer file. */
  let searchGeneration = 0
  /** @type {Promise<PalettePart[]> | null} */
  let palette = null
  /** @type {ReturnType<typeof componentIndex> | null} */
  let index = null
  let indexGeneration = -1
  /** @type {Promise<{by: Map<string, string[]>, begins: (text: string) => boolean}> | null} */
  let described = null
  let describedGeneration = -1
  /** @type {Promise<ReturnType<typeof createSearch>> | null} */
  let local = null
  let localGeneration = -1
  /** @type {Promise<Map<string, string>> | null} */
  let chainEntries = null
  /** The descriptions with a stroke chain and the characters they name, loaded once.
   * @returns {Promise<Map<string, string>> | null} */
  /** @param {AbortSignal} [signal] */
  const loadChains = signal => {
    if (chains === undefined) return null
    chainEntries ??= (async () => readChainEntries(await readText(await load(chains, { signal }))))()
      .catch(error => { chainEntries = null; throw error })
    return chainEntries
  }

  /** @type {Worker | null} */
  let searcher = null
  /** @type {Map<number, { resolve: (value: any) => void, reject: (error: Error) => void }>} */
  const asked = new Map()
  let asks = 0
  /** The description search on this thread, over the table and the forms. */
  const localSearch = async () => {
    const { table, generation } = await readSearch()
    if (local && localGeneration === generation) return local
    const building = local = Promise.all([Promise.resolve(table), formsText !== undefined ? formsText : forms ? load(forms).then(r => r.text()) : '', readSeal(), readSealAssoc()]).then(([found, text, doc, assoc]) => {
      localGeneration = generation
      return createSearch(new Map([...found].map(([char, sequences]) => [char, sequences.map(s => s.text)])), { forms: sealForms(text, doc, assoc?.doc), structuralForms: readStructuralForms(text) })
    }).catch(error => { local = null; throw error })
    localGeneration = generation
    return building
  }
  /** Whether the worker answers what reads the description tables. It downloads the files itself, so
   * a host that hands over its own table or its own `fetch` is answered on this thread, and so is
   * everyone once a worker could not be built or failed before it answered anything. */
  let remote = Boolean(worker && !given && get === download)
  /** The options that name files or carry their contents, for the worker's own adapter. It resolves
   * no address against the page, so each goes absolute. */
  const files = () => {
    const base = globalThis.document?.baseURI ?? globalThis.location?.href
    /** @template T @param {T} value @returns {T | string} */
    const at = value => typeof value === 'string' || value instanceof URL ? new URL(String(value), base).href : value
    return { ids: at(ids), zitools: at(zitools), chise: at(chise), project: at(project), components: at(components), componentsText,
      overwrite: at(overwrite), overwriteText, parts: at(parts), forms: at(forms), formsText, names: at(names), namesText,
      folds: at(folds), foldsText, characters: at(characters), charactersText, chains: at(chains), custom: at(custom),
      customOutlines: at(customOutlines), variations: at(variations), characterInfo: at(characterInfo), layers: at(layers), layersText,
      smallSeal: at(smallSeal), sealIds: at(sealIds), sealIdsText, sealAssociations: at(sealAssociations), sketches: at(sketches), shuishu: at(shuishu), jurchen: at(jurchen), palette: givenPalette }
  }
  /** The worker, built and told its files when first needed. @returns {boolean} whether there is one */
  const start = () => {
    if (searcher) return true
    if (!remote || !worker) return false
    /** @type {Worker | undefined} */
    let made
    try {
      made = worker()
      made.postMessage({ files: files() })
    } catch {
      // A worker that cannot be built (its module on another origin) or told of its files (an
      // address with nothing to resolve it against): this thread answers.
      made?.terminate()
      remote = false
      return false
    }
    const built = made
    let answered = false
    built.onmessage = ({ data }) => {
      answered = true
      const waiting = asked.get(data.id)
      asked.delete(data.id)
      // Outside a browser a worker with nothing to answer does not keep the program running.
      if (!asked.size) /** @type {any} */ (built).unref?.()
      if (data.error === undefined) waiting?.resolve(data.result); else waiting?.reject(new Error(data.error))
    }
    // A worker that fails fails everything asked of it, and the next question starts another; one
    // that never answered is not tried again.
    /** @param {Event} event */
    const failed = event => {
      event.preventDefault()
      built.terminate()
      if (searcher === built) searcher = null
      if (!answered) remote = false
      for (const waiting of asked.values()) waiting.reject(new Error('The table worker failed.'))
      asked.clear()
    }
    built.onerror = failed
    built.onmessageerror = failed
    searcher = built
    return true
  }
  /**
   * A method of the worker's adapter, called there. The signal stays on this thread: an answer
   * nobody waits for any more is dropped.
   * @param {string} method @param {AbortSignal | undefined} signal @param {unknown[]} args
   * @returns {Promise<any>}
   */
  async function inWorker(method, signal, args) {
    const id = ++asks
    const result = await new Promise((resolve, reject) => {
      asked.set(id, { resolve, reject })
      ;/** @type {any} */ (searcher)?.ref?.()
      searcher?.postMessage({ id, method, args })
    })
    signal?.throwIfAborted()
    return result
  }

  /** @param {string | URL} url */
  /** @param {string | URL} url @param {{ signal?: AbortSignal }} [options] */
  const load = async (url, options) => {
    if (tables.has(url)) await held
    const response = await get(url, options)
    if (!response.ok) throw new Error(`${url}: ${response.status}`)
    return response
  }
  /** @type {Promise<ReturnType<typeof createCustomComponents>> | null} */
  let customComponents = null
  /** The dictionary of components no code point names, loaded once. */
  const readCustom = () => customComponents ??= (async () => createCustomComponents(
    typeof custom === 'string' || custom instanceof URL ? JSON.parse(await readText(await load(custom))) : /** @type {import('../core/custom-components.js').CustomComponentsData} */ (custom)))()
    .catch(error => { customComponents = null; throw error })
  /** @type {Promise<import('./types.js').CustomOutlinesData | null> | null} */
  let outlines = null
  /** The outlines some components are shown by, loaded once; a card reads without them. */
  const readOutlines = () => outlines ??= (async () => !customOutlines ? null
    : typeof customOutlines === 'string' || customOutlines instanceof URL ? JSON.parse(await readText(await load(customOutlines))) : customOutlines)()
    .catch(() => { outlines = null; return null })
  /** @type {Promise<import('../core/ucv.js').UcvIndex> | null} */
  let ucvIndex = null
  /** The IRG component variation lists (`data/ucv.json`), loaded once. */
  const readVariations = () => ucvIndex ??= (async () => createUcvIndex(
    typeof variations === 'string' || variations instanceof URL ? JSON.parse(await readText(await load(variations))) : /** @type {import('../core/ucv.js').UcvData} */ (variations)))()
    .catch(error => { ucvIndex = null; throw error })
  /** @type {Promise<Map<string, import('../core/positional.js').PositionalForm>> | null} */
  let positionalForms = null
  /** The components spelled in full where characters write a positional form (`data/positional-forms.tsv`), loaded once. */
  const readPositional = () => positionalForms ??= (async () => readPositionalForms(
    positionalText !== undefined ? positionalText : await readText(await load(/** @type {string | URL} */ (positional)))))()
    .catch(error => { positionalForms = null; throw error })
  /** @type {Promise<import('./seal-data.js').SmallSealData | null> | null} */
  let seal = null
  const readSeal = () => seal ??= (async () => {
    if (!smallSeal) return null
    const doc = typeof smallSeal === 'string' || smallSeal instanceof URL
      ? /** @type {import('./seal-data.js').SmallSealData} */ (JSON.parse(await readText(await load(smallSeal)))) : smallSeal
    sealTable(doc) // Validate the format before exposing any of its data.
    return doc
  })().catch(error => { seal = null; throw error })
  /** @type {Promise<{ doc: import('./seal-associations.js').SealAssociationsData, index: ReturnType<typeof createSealAssociations> } | null> | null} */
  let sealAssoc = null
  const readSealAssoc = () => sealAssoc ??= (async () => {
    if (!sealAssociations) return null
    const doc = typeof sealAssociations === 'string' || sealAssociations instanceof URL
      ? /** @type {import('./seal-associations.js').SealAssociationsData} */ (JSON.parse(await readText(await load(sealAssociations)))) : sealAssociations
    return { doc, index: createSealAssociations(doc) }
  })().catch(error => { sealAssoc = null; throw error })

  /** @type {Promise<import('./jurchen-data.js').JurchenData | null> | null} */
  let jur = null
  const readJurchen = () => jur ??= (async () => {
    if (!jurchen) return null
    const doc = typeof jurchen === 'string' || jurchen instanceof URL
      ? /** @type {import('./jurchen-data.js').JurchenData} */ (JSON.parse(await readText(await load(jurchen)))) : jurchen
    jurchenTable(doc) // Validate the format before exposing any of its data.
    return doc
  })().catch(error => { jur = null; throw error })

  /** @type {Promise<import('./shuishu-data.js').ShuishuData | null> | null} */
  let shui = null
  const readShuishu = () => shui ??= (async () => {
    if (!shuishu) return null
    const doc = typeof shuishu === 'string' || shuishu instanceof URL
      ? /** @type {import('./shuishu-data.js').ShuishuData} */ (JSON.parse(await readText(await load(shuishu)))) : shuishu
    shuishuTable(doc) // Validate the format before exposing any of its data.
    return doc
  })().catch(error => { shui = null; throw error })

  /** @type {Promise<Map<string, string>> | null} */
  let overwriteMap = null
  const overwrites = () => overwriteMap ??= (overwriteText !== undefined ? Promise.resolve(overwriteText) : overwrite ? load(overwrite).then(readText) : Promise.resolve(''))
    .then(text => {
      const map = new Map()
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim() || line.startsWith('#')) continue
        const [sequence, char] = line.split('\t')
        if (!sequence || !char || [...char].length !== 1) continue
        map.set(sequence, char)
      }
      return map
    })
    .catch(error => { overwriteMap = null; throw error })

  const read = () => table ??= Promise.all([
    given ? Promise.resolve(given) : ids ? load(ids).then(readText).then(text => parseIdsTable(text, 'babelstone'))
      : smallSeal || sealIds || sealIdsText !== undefined || shuishu || jurchen ? /** @type {Map<string, Sequence[]>} */ (new Map()) : Promise.reject(new Error('babelStoneAdapter: no `ids` URL or `table` given')),
    zitools ? load(zitools).then(readText).then(text => parseIdsTable(text, 'zitools')) : null,
    chise ? load(chise).then(readText).then(readCorpus) : null,
    project ? load(project).then(readText).then(text => parseIdsTable(text, 'project')) : null,
    componentsText !== undefined ? componentsText : components ? load(components).then(readText) : '',
    readSeal(),
    sealIdsText !== undefined ? parseSealIdsTable(sealIdsText) : sealIds ? load(sealIds).then(readText).then(text => parseSealIdsTable(text)) : null,
  ]).then(([base, fromZitools, fromChise, fromProject, numbered, doc, fromSealIds]) => {
    const parts = readNumberedComponents(/** @type {string} */ (numbered))
    // The project's descriptions come first: a curated reading of a character precedes the source's
    // spelling of the same description, which stays in the table as an alternative.
    let merged = fromProject ? expandNumberedComponents(/** @type {Map<string, Sequence[]>} */ (fromProject), parts) : /** @type {Map<string, Sequence[]>} */ (new Map())
    for (const extra of [base, fromZitools]) if (extra) merged = mergeIdsTables(merged, expandNumberedComponents(/** @type {Map<string, Sequence[]>} */ (extra), parts))
    if (fromChise) merged = mergeIdsTables(merged, /** @type {Map<string, Sequence[]>} */ (fromChise))
    if (doc) merged = mergeIdsTables(merged, sealTable(doc))
    const out = fromSealIds ? mergeIdsTables(merged, /** @type {Map<string, Sequence[]>} */ (fromSealIds)) : merged
    for (const [char, sequences] of out) {
      const kept = sequences.filter(row => row.sources?.includes('project') || !isSupersededDescription(char, row.text))
      if (kept.length !== sequences.length) {
        if (kept.length) out.set(char, kept)
        else out.delete(char)
      }
    }
    return out
  })
    .catch(error => { table = null; throw error })

  /** The characters with a description computed from other characters, and that description.
   * @type {Promise<Map<string, string>> | null} */
  let layered = null
  const readLayers = () => layered ??= (layersText !== undefined ? Promise.resolve(layersText)
    : layers ? load(layers).then(readText) : Promise.resolve(''))
    .then(parseLayers)
    .catch(error => { layered = null; throw error })

  /** The source table with the extra readings, and the generation it was built at.
   * @type {{ generation: number, table: Promise<Map<string, Sequence[]>> } | null} */
  let searchTable = null
  /** The extra readings the table was built from, to notice a retried file bringing something else.
   * @type {{ derived: Map<string, string>, shui: Map<string, string>, jur: Map<string, string> }} */
  let searchUsed = { derived: new Map(), shui: new Map(), jur: new Map() }
  /** The optional readings still missing, and the retry running for them. */
  let lostLayers = false
  let lostShui = false
  let lostJur = false
  /** @type {Promise<void> | null} */
  let retrying = null
  /** The readings as comparable text. @param {Map<string, { text: string }[]>} sequences */
  const byText = sequences => new Map([...sequences].map(([char, texts]) => [char, texts.map(text => text.text).join('|')]))
  /** @param {Map<string, string>} next @param {Map<string, string>} had */
  const differs = (next, had) => next.size !== had.size || [...next].some(([char, text]) => had.get(char) !== text)
  // A missing reading is retried before the next answer, so the rebuild happens as soon as the file
  // comes back; a file that stays away costs one request.
  const retryLost = () => retrying ??= Promise.all([
    lostLayers ? readLayers().then(derived => derived, () => null) : null,
    lostShui ? readShuishu().then(shuiDoc => shuiDoc, () => null) : null,
    lostJur ? readJurchen().then(jurDoc => jurDoc, () => null) : null,
  ]).then(([derived, shuiDoc, jurDoc]) => {
    let changed = false
    if (derived) {
      lostLayers = false
      if (differs(derived, searchUsed.derived)) { searchUsed.derived = derived; changed = true }
    }
    if (shuiDoc) {
      lostShui = false
      const shui = byText(shuishuSequences(shuiDoc))
      if (differs(shui, searchUsed.shui)) { searchUsed.shui = shui; changed = true }
    }
    if (jurDoc) {
      lostJur = false
      const jur = byText(jurchenSequences(jurDoc))
      if (differs(jur, searchUsed.jur)) { searchUsed.jur = jur; changed = true }
    }
    if (changed) searchTable = null
  }, () => {}).finally(() => { retrying = null })
  /**
   * The search table with the extra readings and the generation it was built at. A build carries its
   * own generation, so a cache built while it was pending can never be mistaken for a newer one.
   * @returns {Promise<{ generation: number, table: Map<string, Sequence[]> }>}
   */
  const readSearch = async () => {
    if (searchTable) {
      if (lostLayers || lostShui || lostJur) await retryLost()
      if (searchTable) return { generation: searchTable.generation, table: await searchTable.table }
    }
    lostLayers = false
    lostShui = false
    lostJur = false
    const generation = ++searchGeneration
    const table = Promise.all([
      read(),
      readLayers().catch(() => { lostLayers = true; return new Map() }),
      readShuishu().catch(() => { lostShui = true; return null }),
      readJurchen().catch(() => { lostJur = true; return null }),
    ]).then(([found, derived, shuiDoc, jurDoc]) => {
      /** @type {Map<string, Sequence[]>} */
      const merged = new Map(found)
      for (const [char, text] of derived) {
        const sequences = merged.get(char) ?? []
        if (sequences.some(sequence => sequence.text === text)) continue
        merged.set(char, [{ text, regions: '', derived: true }, ...sequences])
      }
      // The Shuishu and Jurchen decompositions are editorial and carry no source region; a source
      // description of the same character stays ahead of them.
      /** @type {Map<string, Sequence[]>} */
      const shui = shuiDoc ? shuishuSequences(shuiDoc) : new Map()
      /** @type {Map<string, Sequence[]>} */
      const jur = jurDoc ? jurchenSequences(jurDoc) : new Map()
      for (const [char, sequences] of [...shui, ...jur]) {
        const had = merged.get(char) ?? []
        merged.set(char, [...had, ...sequences.filter(own => !had.some(sequence => sequence.text === own.text))])
      }
      searchUsed = { derived, shui: byText(shui), jur: byText(jur) }
      return merged
    }).catch(error => { searchTable = null; throw error })
    searchTable = { generation, table }
    return { generation, table: await table }
  }

  /** @type {Promise<import('../core/sketch-data.js').SketchTemplate[]> | null} */
  let sketchTemplates = null
  /** @param {{ signal?: AbortSignal }} [options] */
  const readSketches = (options = {}) => sketchTemplates ??= (async () => {
    const document = typeof sketches === 'string' || sketches instanceof URL
      ? JSON.parse(await readText(await load(sketches, options))) : sketches
    // A prepared file belongs to the palette it was made for; a host's own palette keeps only the
    // parts it holds, with that palette's counts.
    if (!givenPalette && !parts && !smallSeal && !shuishu && !jurchen) return readSketchTemplates(/** @type {import('../core/sketch-data.js').SketchData} */ (document))
    const rows = await readPalette()
    const prepared = readSketchTemplates(/** @type {import('../core/sketch-data.js').SketchData} */ (document))
    const by = new Map(rows.map(row => [row.part, row]))
    return prepared.filter(template => by.has(template.part)).map(template => {
      const row = by.get(template.part)
      return { ...template, strokes: row?.strokes ?? template.strokes, uses: row?.uses ?? template.uses }
    })
  })().catch(error => { sketchTemplates = null; throw error })

  const readPalette = () => palette ??= Promise.all([
    givenPalette ? Promise.resolve(givenPalette) : parts ? load(parts).then(response => response.json()).then(paletteRows)
      : smallSeal || shuishu || jurchen ? [] : Promise.reject(new Error('babelStoneAdapter: no `parts` URL or `palette` given')),
    readSeal(),
    readShuishu(),
    readJurchen(),
    formsText !== undefined ? formsText : forms ? load(forms).then(response => response.text()).catch(() => '') : '',
  ]).then(([base, doc, shuiDoc, jurDoc, text]) => {
    const rows = doc || shuiDoc || jurDoc ? [...new Map([...base, ...(doc?.parts ?? []), ...(shuiDoc?.parts ?? []), ...(jurDoc?.parts ?? [])].map(p => [p.part, p])).values()] : base
    // Keep reviewed contextual search substitutions out of palette families.
    const safe = text.split('\n').filter(line => !line.split('\t').slice(0, 2).some(char => PALETTE_SEPARATE.has(char))).join('\n')
    // Variant forms and look-alikes join one group.
    const groups = readForms(safe)
    for (const root of groups.values()) groups.set(root, root)
    /** @param {string} char @returns {string} */
    const find = char => { let root = char; while (groups.has(root) && groups.get(root) !== root) root = /** @type {string} */ (groups.get(root)); return root }
    const grouped = (/** @type {PalettePart} */ part) => (part.kind === 'c' || part.kind === 'd') && !isSequence(part.part) && !PALETTE_SEPARATE.has(part.part)
    for (const part of rows) {
      if (!part.group || !grouped(part) || PALETTE_SEPARATE.has(part.group)) continue
      const a = find(part.group), b = find(part.part)
      groups.set(a, a)
      if (a !== b) groups.set(b, a)
    }
    const sizes = new Map()
    for (const part of rows) if (grouped(part) && groups.has(part.part)) sizes.set(find(part.part), (sizes.get(find(part.part)) ?? 0) + 1)
    return rows.map(part => {
      if (grouped(part) && groups.has(part.part) && sizes.get(find(part.part)) > 1) return { ...part, group: find(part.part) }
      const { group, ...rest } = part
      return group ? rest : part
    })
  })
    .catch(error => { palette = null; throw error })

  // The names the component search knows, and the forms table that opens a name's component into
  // the forms that stand for it, loaded together once.
  /** @type {Promise<{ search: ReturnType<typeof createNameSearch>['search'], forms: Map<string, string>, reverse: Map<string, Set<string>> }> | null} */
  let named = null
  /** @type {Promise<ReturnType<typeof createNameSearch>> | null} */
  let characterNames = null
  const characterIndex = () => characterNames ??= Promise.all([
    charactersText !== undefined ? charactersText : characters ? load(characters).then(readText) : '',
    foldsText !== undefined ? foldsText : folds ? load(folds).then(response => response.text()).catch(() => '') : '',
  ]).then(([text, foldText]) => {
    let folds = new Map()
    try { folds = readFolds(foldText) } catch { /* names as they are written */ }
    return createNameSearch(readNames(text), { folds })
  }).catch(error => { characterNames = null; throw error })

  const nameIndex = () => named ??= Promise.all([
    namesText !== undefined ? namesText : names ? load(names).then(response => response.text()) : '',
    // A names table without the forms or folds tables still finds the component the name records.
    formsText !== undefined ? formsText : forms ? load(forms).then(response => response.text()).catch(() => '') : '',
    foldsText !== undefined ? foldsText : folds ? load(folds).then(response => response.text()).catch(() => '') : '',
  ]).then(([nameText, formText, foldText]) => {
    // A broken forms or folds table costs the search those forms or folds, not its names.
    let byForm = new Map()
    try { byForm = readForms(formText) } catch { /* names as they are written */ }
    let folds = new Map()
    try { folds = readFolds(foldText) } catch { /* names as they are written */ }
    const { search } = createNameSearch(readNames(nameText), { folds })
    /** @type {Map<string, Set<string>>} */
    const reverse = new Map()
    for (const [form, canonical] of byForm) {
      let classForms = reverse.get(canonical)
      if (!classForms) reverse.set(canonical, classForms = new Set([canonical]))
      classForms.add(form)
    }
    return { search, forms: byForm, reverse }
  }).catch(error => { named = null; throw error })

  // The palette's parts, as the set a named component's other forms must belong to, and how often
  // each is used, to put the forms people meet first. Without a palette every component form is offered.
  /** @type {Promise<{ parts: Set<string>, uses: Map<string, number>, rank: Map<string, number>, strokes: Map<string, number> } | null> | null} */
  let namePalette = null
  const paletteForNames = () => {
    if (!parts && !givenPalette) return Promise.resolve(null)
    return namePalette ??= readPalette().then(rows => {
      /** @type {Set<string>} */
      const held = new Set()
      /** @type {Map<string, number>} */
      const uses = new Map()
      /** @type {Map<string, number>} */
      const rank = new Map()
      /** The counts of parts no stroke table lists. @type {Map<string, number>} */
      const strokes = new Map()
      for (const row of rows) {
        held.add(row.part)
        uses.set(row.part, row.uses ?? 0)
        rank.set(row.part, row.kind === 'c' ? 2 : row.kind === 's' ? 1 : 0)
        if (row.names && row.strokes != null) strokes.set(row.part, row.strokes)
      }
      return { parts: held, uses, rank, strokes }
    }).catch(() => { namePalette = null; return null })
  }

  /**
   * The forms of `char` a component search offers: the component itself first, then the forms that
   * stand for the same component, the ones people meet most first. A form outside the palette is
   * left out when there is one; the component itself always stays.
   * @param {string} char
   * @param {{ parts: Set<string>, uses: Map<string, number> } | null} palette
   * @param {{ forms: Map<string, string>, reverse: Map<string, Set<string>> }} index
   */
  function formsOf(char, palette, index) {
    // 斗 (radical 68) and 鬥 (radical 191) are different radicals; the forms table folds them for
    // the description search, but a name that finds one should not offer the other.
    if (SEPARATE.has(char)) return [char]
    const canonical = index.forms.get(char) ?? char
    const members = new Set([char, canonical, ...(index.reverse.get(canonical) ?? [])])
    /** @type {string[]} */
    const forms = [char]
    for (const form of members) {
      if (form === char || SEPARATE.has(form) || !isComponent(form)) continue
      const point = /** @type {number} */ (form.codePointAt(0))
      // The Kangxi Radicals block is a compatibility spelling of the unified ideograph: ⽔ for 水.
      if (point >= 0x2F00 && point <= 0x2FD5) continue
      if (palette) {
        if (!palette.parts.has(form)) continue
        // A form used once or twice is a rare spelling; the palette's own grid is the place for it.
        if ((palette.uses.get(form) ?? 0) < 5) continue
      }
      forms.push(form)
    }
    forms.sort((a, b) => a === char ? -1 : b === char ? 1
      : (palette?.uses.get(b) ?? 0) - (palette?.uses.get(a) ?? 0) || /** @type {number} */ (a.codePointAt(0)) - /** @type {number} */ (b.codePointAt(0)))
    return forms
  }

  /** Whether `char` is a compatibility code point (Kangxi Radicals or CJK Compatibility Ideographs). @param {string} char */
  const isCompat = char => {
    const point = char.codePointAt(0)
    if (point === undefined) return false
    return (point >= 0x2F00 && point <= 0x2FD5) || (point >= 0xF900 && point <= 0xFAFF) || (point >= 0x2F800 && point <= 0x2FA1F)
  }

  // Similar-shaped and radical-variant components from `component-forms.tsv` and the palette's
  // lookalike groups, indexed once for `variants(part)`.
  /** @type {Promise<Map<string, import('./types.js').Swap[]>> | null} */
  let variantIndex = null
  const readVariants = () => variantIndex ??= Promise.all([
    formsText !== undefined ? formsText : forms ? load(forms).then(response => response.text()) : '',
    parts || givenPalette ? readPalette() : null,
  ]).then(([formText, rows]) => {
    /** @type {Map<string, string>} */
    const parent = new Map()
    /** @param {string} char */
    const find = char => { let root = char; while (parent.has(root) && parent.get(root) !== root) root = /** @type {string} */ (parent.get(root)); return root }
    /** @param {string} a @param {string} b */
    const union = (a, b) => {
      if (!a || !b || SEPARATE.has(a) || SEPARATE.has(b)) return
      const ra = find(a), rb = find(b)
      parent.set(ra, ra)
      parent.set(rb, rb)
      if (ra !== rb) parent.set(rb, ra)
    }
    let byForm = new Map()
    try { byForm = readForms(formText) } catch { /* palette lookalikes only */ }
    for (const [form, canonical] of byForm) union(form, canonical)
    /** @type {Set<string> | null} */
    let paletteParts = null
    /** @type {Map<string, number> | null} */
    let paletteUses = null
    if (rows) {
      paletteParts = new Set()
      paletteUses = new Map()
      for (const row of rows) {
        paletteParts.add(row.part)
        paletteUses.set(row.part, row.uses ?? 0)
        if ('group' in row && row.group && !isSequence(row.part) && !isSequence(row.group)) union(row.part, row.group)
      }
    }
    /** @type {Map<string, string[]>} */
    const groups = new Map()
    for (const char of parent.keys()) {
      const root = find(char)
      let members = groups.get(root)
      if (!members) groups.set(root, members = [])
      members.push(char)
    }
    /** @type {Map<string, import('./types.js').Swap[]>} */
    const swaps = new Map()
    for (const members of groups.values()) {
      const usable = members.filter(char => {
        if (!isComponent(char) || isCompat(char)) return false
        if (paletteParts && !paletteParts.has(char)) return false
        return true
      })
      if (!usable.length) continue
      usable.sort((a, b) => (paletteUses?.get(b) ?? 0) - (paletteUses?.get(a) ?? 0)
        || /** @type {number} */ (a.codePointAt(0)) - /** @type {number} */ (b.codePointAt(0)))
      for (const char of members) {
        const others = usable.filter(candidate => candidate !== char).map(candidate => ({ char: candidate }))
        if (others.length) swaps.set(char, others)
      }
    }
    return swaps
  }).catch(error => { variantIndex = null; throw error })

  /** The characters typed, or the code points written. @param {string} text */
  function typed(text) {
    /** @type {string[]} */
    const chars = []
    // A code point written U+4E00, or as bare hex (with a digit) when that is all there is.
    const hex = /^(?=.*\d)[0-9A-Fa-f]{4,6}$/.test(text) ? [text] : [...text.matchAll(/[Uu]\+([0-9A-Fa-f]{4,6})/g)].map(match => match[1])
    for (const value of hex) { const code = parseInt(value, 16); if (code <= 0x10FFFF) chars.push(String.fromCodePoint(code)) }
    // An ASCII letter or digit counts only alone: a word or a code point's digits names none.
    const rest = [...text.replace(/[Uu]\+[0-9A-Fa-f]{4,6}/g, '')]
    for (const char of rest) {
      if (!isComponent(char)) continue
      // A Latin letter or Hangul syllable in a longer query is part of a word; scripts that
      // components use (ideographs, kana, Bopomofo) still count.
      if (rest.length > 1 && !(SCRIPT.test(char) || unicodeProperty('ideographic', char))) continue
      chars.push(char)
    }
    return [...new Set(chars)].filter(isComponent).map(char => ({ char, label: codePoint(char) }))
  }

  /** @type {Promise<{ doc: import('./character-info.js').CharacterInfoData, seal: import('./seal-data.js').SmallSealData | null, lookup: ReturnType<typeof createCharacterInfo> }> | null} */
  let information = null
  const readInformation = () => information ??= Promise.all([
    typeof characterInfo === 'string' || characterInfo instanceof URL
      ? load(characterInfo).then(readText).then(JSON.parse) : characterInfo,
    readSeal(),
  ]).then(([doc, seal]) => ({ doc, seal, lookup: createCharacterInfo(doc, seal) }))
    .catch(error => { information = null; throw error })

  /** Existing form and lookup mappings, retained as labelled search links.
   * @param {string} text @param {{char: string, label: string}[]} direct */
  async function relatedSeeds(text, direct) {
    const hits = [...direct]
    if (formsText !== undefined || forms) {
      try {
        const index = await nameIndex()
        for (const hit of direct) for (const char of formsOf(hit.char, null, index)) {
          if (char !== hit.char) hits.push({ char, label: `form of ${hit.char}` })
        }
      } catch { /* Literal characters and meaning data remain searchable. */ }
    }
    const [doc, assoc] = await Promise.all([readSeal(), readSealAssoc()])
    const query = direct.length === 1 ? direct[0].char : text
    if (doc) {
      const drawable = new Set([...Object.keys(doc.table), ...doc.parts.map(p => p.part)])
      for (const hit of sealNames(doc, query)) {
        if (isSmallSeal(hit.char) && !drawable.has(hit.char)) continue
        const old = isSmallSeal(query) ? query : hit.char
        const modern = isSmallSeal(query) ? hit.char : query
        const alias = modern === '口' && doc.modern[old]?.includes('𠙵')
        hits.push({ ...hit, label: alias ? `lookup · ${hit.label}` : hit.label })
      }
    }
    if (assoc) {
      const seen = new Set(hits.map(h => h.char))
      for (const hit of sealAssociationNames(assoc.index, query)) {
        if (seen.has(hit.char)) continue
        seen.add(hit.char)
        hits.push({ char: hit.char, label: hit.label })
      }
    }
    return hits
  }

  /** @param {{ char: string, label: string }[]} hits @param {number} limit */
  function uniqueHits(hits, limit) {
    const seen = new Set(), result = []
    for (const hit of hits) {
      if (seen.has(hit.char)) continue
      seen.add(hit.char); result.push(hit)
      if (result.length >= limit) break
    }
    return result
  }

  /** @type {Promise<ReturnType<typeof createRelationSearch>> | null} */
  let relations = null
  let relationsGeneration = -1
  const relationIndex = async () => {
    const built = given || ids || smallSeal || sealIds || sealIdsText !== undefined || shuishu || jurchen ? await readSearch() : { generation: searchGeneration, table: new Map() }
    if (relations && relationsGeneration === built.generation) return relations
    const building = relations = Promise.all([readInformation(), Promise.resolve(built.table)])
      .then(([{ doc, seal }, found]) => createRelationSearch(doc, seal, found))
      .catch(error => { relations = null; throw error })
    relationsGeneration = built.generation
    return building
  }

  /** @type {IdsAdapter & { table: () => Promise<Map<string, Sequence[]>> }} */
  const here = {
    async table() {
      const { table } = await readSearch()
      const sorted = new Map()
      for (const [char, rows] of table) sorted.set(char, byRank(rows))
      return sorted
    },
    ...(custom ? {
      async customComponents(/** @type {import('./types.js').Options} */ { signal } = {}) {
        signal?.throwIfAborted()
        return (await readCustom()).components
      },
      async customPart(/** @type {string} */ text, /** @type {import('./types.js').Options} */ { signal } = {}) {
        signal?.throwIfAborted()
        const part = (await readCustom()).describe(text)
        if (!part) return null
        const read = await readOutlines()
        signal?.throwIfAborted()
        for (const name of [text, ...part.names.map(name => name.text)]) {
          const from = read?.names[name], d = from === undefined ? undefined : read?.outlines[from]
          if (from !== undefined && d) return { ...part, outline: { d, from, source: read?.source.title ?? '' } }
        }
        return part
      },
      async drawable(/** @type {string} */ sequence, /** @type {import('./types.js').Options} */ { signal } = {}) {
        signal?.throwIfAborted()
        return /[{&#(㇯]/.test(sequence) ? (await readCustom()).drawableLeaves(sequence) : { text: sequence, leaves: [] }
      },
    } : {}),
    ...(positional || positionalText !== undefined ? { positionalForms: readPositional } : {}),
    ...(forms || formsText !== undefined || parts || givenPalette ? {
      async variants(/** @type {string} */ part, /** @type {import('./types.js').Options} */ { signal } = {}) {
        signal?.throwIfAborted()
        const index = await readVariants()
        signal?.throwIfAborted()
        return index.get(part) ?? []
      },
    } : {}),
    ...(variations ? {
      async formed(/** @type {string} */ sequence, /** @type {import('./types.js').Options} */ { signal } = {}) {
        signal?.throwIfAborted()
        return formedText(sequence, await readVariations())
      },
    } : {}),
    ...(characterInfo ? { async characterInfo(/** @type {string} */ char, /** @type {import('./types.js').Options} */ { signal } = {}) {
      signal?.throwIfAborted()
      const { doc, lookup } = await readInformation()
      const info = lookup(char)
      if (info?.script === 'component' && (given || ids || smallSeal || sealIds || sealIdsText !== undefined || shuishu || jurchen)) {
        info.relations.push(...componentExamples(char, doc, (await readSearch()).table))
        // The examples are glossed from Open Tangut and described in BabelStone's Tangut IDS; the card
        // shows each source once, so they join the record's own sources through the same merge.
        const added = []
        if (info.relations.some(r => r.kind === 'usage')) added.push(openTangutSource, { label: 'Andrew West · Tangut IDS', url: 'https://www.babelstone.co.uk/Tangut/TangutIDS.txt', note: /** @type {const} */ ('tangutIds') })
        info.sources = mergeSources([...info.sources, ...added])
        info.sourceSites = /** @type {import('./character-info.js').SourceKind[]} */ (info.sources.map(source => source.note))
      }
      signal?.throwIfAborted()
      return info
    } } : {}),
    /** @param {string} char @param {import('./types.js').Options} [options] */
    async structure(char, { signal } = {}) {
      // A component no code point names is described by what it is in the other tables.
      if (custom && isCustom(char)) {
        const row = (await readCustom()).get(char)
        signal?.throwIfAborted()
        const seen = new Set()
        return [...(row?.fragment ? [{ text: row.fragment, regions: '', sources: ['babelstone'] }] : []),
          ...(row?.equivalents ?? []).filter(item => item.basis === 'difference').map(item => ({ text: item.text, regions: '', sources: [item.in] }))]
          .filter(sequence => !seen.has(sequence.text) && seen.add(sequence.text))
      }
      const found = (await readSearch()).table.get(char) ?? []
      signal?.throwIfAborted()
      // A computed character-first description replaces its source in the decomposition tree;
      // both remain indexed for search. Preserve malformed descriptions as source text.
      const derived = found.find(sequence => sequence.derived)
      // The BabelStone entry the layer was built from is replaced by the computed description; the
      // other descriptions, including descriptions supplied by the host, stay.
      if (derived) {
        const rest = found.filter(sequence => !sequence.derived)
        // The source row the layer replaced carries the same text as the computed description.
        const at = rest.findIndex(sequence => sequence.text === derived.text)
        rest.splice(at >= 0 ? at : 0, 1)
        return [derived, ...byRank(rest)]
      }
      return byRank(found.filter(sequence => isSequence(sequence.text) ||
        (/^[\u{17000}-\u{187FF}\u{18D00}-\u{18D7F}]$/u.test(char) &&
         /^[\u{18800}-\u{18AFF}\u{18D80}-\u{18DFF}]$/u.test(sequence.text))))
    },
    /** @param {string} query @param {import('./types.js').Options} [options] */
    async search(query, { limit = 24, signal } = {}) {
      if (limit <= 0) return []
      signal?.throwIfAborted()
      const text = query.trim()
      if (!text) return []
      // A part's identifier, with or without its marks, is that part and nothing else.
      const identifier = /^(?:&(X-\d{5});|(X-\d{5}))$/i.exec(text)
      if (identifier) {
        const char = `&${(identifier[1] ?? identifier[2]).toUpperCase()};`
        const palette = await paletteForNames()
        signal?.throwIfAborted()
        const part = custom ? (await readCustom()).describe(char) : undefined
        signal?.throwIfAborted()
        if (part || palette?.parts.has(char)) {
          const strokes = palette?.strokes.get(char)
          return [{ char, label: part?.description ?? char.slice(1, -1), ...(strokes === undefined ? {} : { strokes }) }]
        }
      }
      const direct = typed(text)
      // One ideograph typed on its own is that component; names are for what is longer than one.
      // A lone letter or syllable (수, の) also searches readings, so Korean and kana names work.
      const single = [...text].length === 1 && isComponent(text)
      const singleIdeograph = single && (unicodeProperty('ideographic', text) || IDEOGRAPH.test(text) || KANA.test(text))
      // A lone kana stays the kana in a part search, but characters read as it: き finds 生 by name.
      const singleIdeographOnly = single && (unicodeProperty('ideographic', text) || IDEOGRAPH.test(text))
      /** @type {{ char: string, label: string, rank?: number }[]} */
      let hits = direct
      /** The whole characters a name finds, after the components and their relations. @type {{ char: string, label: string }[]} */
      let vocabulary = []
      // The component table opens a name into its forms; the character vocabulary offers the
      // characters it names.
      if (!singleIdeograph) {
        /** @type {{ char: string, label: string, rank?: number }[]} */
        const named = []
        if (namesText !== undefined || names) {
          try {
            const index = await nameIndex()
            const found = index.search(text, { limit })
            if (found.length) {
              const palette = await paletteForNames()
              // The closest names first; among names that fit equally, the components people meet most.
              const ordered = found.map((hit, at) => ({ hit, at })).sort((a, b) =>
                a.hit.score - b.hit.score
                || (a.hit.score === 0 ? (palette?.rank.get(b.hit.char) ?? 0) - (palette?.rank.get(a.hit.char) ?? 0) : 0)
                || (a.hit.score === 0 ? (palette?.uses.get(b.hit.char) ?? 0) - (palette?.uses.get(a.hit.char) ?? 0) : 0)
                || a.at - b.at).map(({ hit }) => hit)
              for (const hit of ordered) for (const char of formsOf(hit.char, palette, index)) {
                // A part no code point names is found by nothing but its names, so the whole name puts it first.
                named.push({ char, label: hit.label, ...(hit.score === 0 && isCustom(char) ? { rank: 0.5 } : {}) })
              }
            }
          } catch { /* The names are a convenience; the characters typed still stand. */ }
        }
        if (named.length) hits = [...named, ...direct]
      }
      if (!singleIdeographOnly && (charactersText !== undefined || characters)) {
        try {
          vocabulary = (await characterIndex()).search(text, { limit }).map(({ char, label }) => ({ char, label }))
        } catch { /* The vocabulary is a convenience; the components still stand. */ }
      }
      if (characterInfo) hits = [...await relatedSeeds(text, direct), ...hits]
      if (shuishu) {
        const doc = await readShuishu()
        // A typed character or chart name stands with the components; a reading or meaning ranks
        // below the vocabulary, which knows the query better. A character named by a whole
        // description stands ahead of the characters the description is written with.
        if (doc) {
          const named = shuishuNames(doc, text)
          const built = named.filter(hit => hit.rank === 0)
          hits = [...built, ...hits, ...named.filter(hit => hit.rank !== 0)]
        }
      }
      if (jurchen) {
        try {
          const doc = await readJurchen()
          // As with Shuishu: a typed character stands with the components, a reading or stroke code below.
          if (doc) {
            const named = jurchenNames(doc, text, limit)
            // A typed variant sequence is what was asked for, ahead of the base the direct hits split
            // off; so is the character a whole description builds, ahead of its parts.
            const first = named.filter(hit => hit.rank === 0 || hit.rank === undefined && [...hit.char].length > 1)
            hits = [...first, ...hits, ...named.filter(hit => !first.includes(hit))]
          }
        } catch {
          signal?.throwIfAborted() // The other hits stand without the Jurchen index.
        }
      }
      if (!characterInfo && (smallSeal || sealAssociations)) {
        const [doc, assoc] = await Promise.all([readSeal(), readSealAssoc()])
        const query = direct.length === 1 ? direct[0].char : text
        if (doc) hits = [...hits, ...sealNames(doc, query)]
        if (assoc) {
          const seen = new Set(hits.map(h => h.char))
          for (const hit of sealAssociationNames(assoc.index, query)) {
            if (!seen.has(hit.char)) { seen.add(hit.char); hits = [...hits, { char: hit.char, label: hit.label }] }
          }
        }
      }
      let ranked = false
      if (characterInfo) {
        try {
          // A whole character from the vocabulary ranks below the components, the forms that stand
          // for them and the characters related to those, above the meanings only the query names.
          const seeds = vocabulary.length ? [...hits, ...vocabulary.map(hit => ({ ...hit, rank: 3 }))] : hits
          hits = (await relationIndex()).search(text, { limit, seeds })
          ranked = true
        } catch (error) {
          signal?.throwIfAborted()
          if (!hits.length && !vocabulary.length) throw error
        }
      }
      // Without relations to rank them, the vocabulary's characters follow the components but stay
      // ahead of the readings and meanings, which only name a character second hand.
      if (!ranked) hits = [...hits.filter(hit => (hit.rank ?? 0) < 4), ...vocabulary, ...hits.filter(hit => (hit.rank ?? 0) >= 4)]
      signal?.throwIfAborted()
      const counts = hits.some(hit => isCustom(hit.char)) ? (await paletteForNames())?.strokes : undefined
      return uniqueHits(hits, limit).map(hit => counts?.has(hit.char) ? { ...hit, strokes: counts.get(hit.char) } : hit)
    },
    async overwrite(sequence) {
      const char = (await overwrites()).get(sequence.trim())
      return char ? [char] : []
    },
    /** @param {string} sequence @param {import('./types.js').Options & { exact?: boolean }} [options] */
    async encoded(sequence, { exact: onlyTagged = false, signal } = {}) {
      // Rebuilt when the search table gains a reading of the layer file; a failed load is tried
      // again on the next call, and the source index serves until then.
      const search = await readSearch()
      if (!described || describedGeneration !== search.generation) {
        described = Promise.resolve(search.table).then(found => {
          /** @type {Map<string, string[]>} */
          const by = new Map()
          for (const [char, sequences] of found) for (const { text } of sequences) {
            if (!isSequence(text)) continue
            const chars = by.get(text)
            if (chars) { if (!chars.includes(char)) chars.push(char) } else by.set(text, [char])
          }
          // The descriptions under their first two code points: a text of two or more is compared
          // with the few that open as it does.
          /** @param {string} text */
          const opening = text => {
            const first = /** @type {number} */ (text.codePointAt(0)) > 0xFFFF ? 2 : 1
            return text.slice(0, first + ((text.codePointAt(first) ?? 0) > 0xFFFF ? 2 : 1))
          }
          /** @type {Map<string, string[]>} */
          const opened = new Map()
          for (const text of by.keys()) {
            const key = opening(text), same = opened.get(key)
            if (same) same.push(text); else opened.set(key, [text])
          }
          /** Whether some description begins with `text`. @param {string} text */
          const begins = text => {
            const key = opening(text)
            if (key.length === text.length && !opened.has(key)) return [...opened.keys()].some(known => known.startsWith(text))
            return (opened.get(key) ?? []).some(known => known.startsWith(text))
          }
          return { by, begins }
        }).catch(error => { described = null; throw error })
        describedGeneration = search.generation
      }

      const { by, begins } = await described
      signal?.throwIfAborted()
      const tree = parse(sequence.trim()).tree
      if (!tree || typeof tree === 'string') return []
      // Each subtree can be written out or replaced by any character it describes. Resolve from
      // the leaves upward so nested expansions work without expanding the entire character table.
      /** @param {import('../core/ids.js').Part} root @returns {string[]} */
      const resolve = root => {
        if (!root || typeof root === 'string') return []
        /** @param {import('../core/ids.js').Part} part @returns {string[]} */
        const descriptions = part => {
          if (typeof part === 'string') return [part]
          if (!part) return []
          let written = [part.note ? `${part.op}[${part.note}]` : part.op]
          for (const child of part.parts) {
            const choices = descriptions(child)
            written = written.flatMap(prefix => choices.map(choice => prefix + choice).filter(begins))
          }
          return [...new Set([write(part), ...written.flatMap(text => by.get(text) ?? [])])]
        }
        let written = [root.note ? `${root.op}[${root.note}]` : root.op]
        for (const child of root.parts) {
          const choices = descriptions(child)
          written = written.flatMap(prefix => choices.map(choice => prefix + choice).filter(begins))
        }
        return written.flatMap(text => by.get(text) ?? [])
      }
      /** @param {string} char @returns {import('../core/ids.js').Node[]} */
      const expand = char => {
        /** @type {import('../core/ids.js').Node[]} */
        const out = []
        for (const { text } of search.table.get(char) ?? []) {
          const parsed = parse(text).tree
          if (parsed && typeof parsed !== 'string') out.push(parsed)
        }
        return out
      }
      /** @param {import('../core/ids.js').Part} root @returns {string[]} */
      const resolveReassociated = root => {
        /** @type {string[]} */
        const found = []
        for (const candidate of reassociateTrees(root, expand)) {
          for (const char of resolve(candidate)) if (!found.includes(char)) found.push(char)
        }
        return found
      }
      // ⿻[1:]丨日 names 甲 where ⿻丨日 names 申: try the modifiers first, then without them.
      const exact = resolve(tree)
      if (onlyTagged) return [...new Set(exact.length ? exact : resolveReassociated(tree))]
      /** Whether any node of the tree carries a modifier; a tree without one needs one lookup.
       * @param {import('../core/ids.js').Part} part @returns {boolean} */
      const modified = part => typeof part === 'object' && part !== null
        && (Boolean(part.note) || part.parts.some(modified))
      if (!modified(tree)) return [...new Set(exact.length ? exact : resolveReassociated(tree))]
      /** The tree without the modifiers a description narrows, for the descriptions it names
       * anyway. @param {import('../core/ids.js').Part} part @returns {import('../core/ids.js').Part} */
      const plain = part => typeof part !== 'object' || part === null
        ? part : { op: part.op, parts: part.parts.map(plain), ...keptTurn(part) }
      const plainTree = plain(tree)
      const combined = [...new Set([...exact, ...resolve(plainTree)])]
      return combined.length ? combined : [...new Set(resolveReassociated(plainTree))]
    },
    /** @param {string} query @param {import('./types.js').Options} [options] */
    async findByStructure(query, { limit = 60, signal } = {}) {
      signal?.throwIfAborted()
      const result = (await localSearch()).structure(query, { limit })
      signal?.throwIfAborted()
      return result
    },
    /** @param {string} query @param {import('./types.js').Options} [options] */
    async findByUnknownStructure(query, { limit = 60, signal } = {}) {
      signal?.throwIfAborted()
      const search = await localSearch()
      await search.prepare({ pause })
      const result = search.unknownStructure(query, { limit })
      signal?.throwIfAborted()
      return result
    },
    /** @param {string} query @param {import('./types.js').Options & { componentLookup?: boolean }} [options] */
    async findByIds(query, { limit = 60, signal, componentLookup = true } = {}) {
      const search = await localSearch()
      await search.prepare({ pause })
      const result = search.search(query, { limit, componentLookup })
      signal?.throwIfAborted()
      return result
    },
    /** @param {string} text @param {import('./types.js').Options} [options] */
    async chainCharacter(text, { signal } = {}) {
      const entries = await loadChains(signal)
      signal?.throwIfAborted()
      return entries ? chainName(entries, text) : null
    },
    /** @param {string} query @param {import('./types.js').Options} [options] */
    async findSimilar(query, { limit = 60, signal } = {}) {
      const search = await localSearch()
      await search.prepare({ pause })
      // A similar search is several searches: whoever else waited for the index is answered first.
      await turn()
      const result = search.similar(query, { limit })
      signal?.throwIfAborted()
      return result
    },
    /** @param {string} query @param {import('./types.js').Options} [options] */
    async findRecombined(query, { limit = 60, signal } = {}) {
      const search = await localSearch()
      await search.prepare({ pause })
      const result = search.recombine(query, { limit })
      signal?.throwIfAborted()
      return result
    },
    async containing(asked, { limit = 24 } = {}) {
      const [built, search] = await Promise.all([readSearch(), smallSeal || sealAssociations ? localSearch() : null])
      if (!index || indexGeneration !== built.generation) {
        index = componentIndex(new Map([...built.table].map(([char, sequences]) => [char, sequences.map(s => s.text)])), { fold: search?.fold })
        indexGeneration = built.generation
      }
      return index.search(asked, limit)
    },
    /** @param {string} sequence @param {import('./types.js').Options} [options] */
    async convertToSeal(sequence, { signal } = {}) {
      const [assoc, built] = await Promise.all([readSealAssoc(), readSearch()])
      signal?.throwIfAborted()
      if (!assoc) return null
      return hanToSealIds(sequence, assoc.index, {
        expand: han => built.table.get(han)?.map(entry => entry.text) ?? null,
      })
    },
    parts: readPalette,
    ...(sketches !== undefined ? { sketchTemplates: readSketches } : {}),
  }
  if (!remote) return here
  // What reads the description tables is asked of the worker; this thread answers the rest, a custom
  // component's description, which no table holds, and everything once there is no worker.
  /** @type {Record<string, (...args: any[]) => Promise<any>>} */
  const forwarded = {}
  for (const method of TABLE_METHODS) {
    const local = /** @type {Record<string, ((...args: any[]) => Promise<any>) | undefined>} */ (/** @type {unknown} */ (here))[method]
    if (!local) continue
    forwarded[method] = async (...args) => {
      const last = args.at(-1), options = last && typeof last === 'object' ? last : null
      /** @type {AbortSignal | undefined} */
      const signal = options?.signal
      if (method === 'structure' && custom && isCustom(args[0])) return local(...args)
      signal?.throwIfAborted()
      // Character information reads the tables for a component only, so it does not wait with them.
      if (method !== 'characterInfo') await held
      if (!start()) return local(...args)
      if (!options) return inWorker(method, signal, args)
      const { signal: _, ...rest } = options
      return inWorker(method, signal, [...args.slice(0, -1), rest])
    }
  }
  return /** @type {typeof here} */ ({ ...here, ...forwarded })
}
