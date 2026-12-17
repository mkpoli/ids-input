<script>
  // Every form no code point names, one row each: its identifier, the names BabelStone, CHISE and
  // zi.tools give it, what it is in each notation, and the characters it stands in. A reader can add
  // pairs, which show beside the form they name.
  import { onMount, untrack } from 'svelte'
  import { matchesTian, tianLabel } from './lib/tian.js'
  import PageHeader from './ui/PageHeader.svelte'
  import Segmented from './ui/controls/Segmented.svelte'
  import TextField from './ui/controls/TextField.svelte'
  import { translator } from '../src/svelte/index.js'
  import { LOCALES, appMessages } from './lib/locales.js'
  import { load, save } from './lib/storage.js'
  import { importPairs, parsePair, parseSide } from './lib/equivalences.js'
  import dataUrl from '@han-compose/composer/data/custom-components.json.gz?url'
  import outlinesUrl from '../data/custom-outlines.json.gz?url'
  import partsUrl from '../data/ids-parts.json?url'
  import formsRaw from '../data/component-forms.tsv?raw'
  import formsJsonUrl from '@han-compose/composer/data/custom-forms.json?url'
  import formsTsvUrl from '@han-compose/composer/data/custom-forms.tsv?url'
  import formsCsvUrl from '@han-compose/composer/data/custom-forms.csv?url'
  import ledgerUrl from '../data/custom-ids.tsv?url'
  import Menu from './ui/Menu.svelte'
  import { SvelteMap, SvelteSet } from 'svelte/reactivity'
  import { chainPath } from '../src/core/chain-shape.js'
  import engineOutlines from 'ids-engine-outlines'
  import { createCustomComponents, customsOf, parse, readForms } from '../src/core/index.js'
  import { STROKE_KEYS } from '../src/core/stroke-order.js'
  import { loadCharacterStrokeOrders, loadStrokeOrders, loadStrokeRecords } from '../src/svelte/strokes.js'
  import { COMPOSER_BASE, COMPOSER_BASES, readFrom } from './lib/composer.js'
  import { createIconDrawings } from './lib/icons.js'
  import { formRows, matches, querySummary, segments } from './lib/custom-forms.js'
  import { STROKE_TAIL, deriveFormStrokes, matchFormStrokeOrder, nextFormStrokes } from './lib/unencoded-strokes.js'
  import { formOutlineSvg, positionalCutsOf } from './lib/unencoded-variants.js'

  const params = new URLSearchParams(location.search)
  const wanted = String(params.get('lang') ?? load('locale', null) ?? navigator.language ?? '')
  const traditional = /^zh-(?:Hant|TW|HK|MO)\b/i
  let locale = $state(LOCALES.find(([code]) => code === wanted)?.[0]
    ?? (traditional.test(wanted) ? 'zh-Hant' : undefined)
    ?? LOCALES.find(([code]) => wanted.startsWith(code.split('-')[0]))?.[0] ?? 'en')
  $effect(() => save('locale', locale))
  $effect(() => { document.documentElement.lang = locale })
  const messages = $derived(LOCALES.find(([code]) => code === locale)?.[2])
  const t = $derived(translator({ ...appMessages('en'), ...messages, ...appMessages(locale) }, locale))


  /** @typedef {import('./lib/custom-forms.js').FormRow} Row */
  /** @type {import('../src/core/custom-components.js').CustomComponentsData | null} */
  let doc = $state.raw(null)
  let failed = $state(false)
  /** GlyphWiki's glyph for a CHISE entity: the entity's GlyphWiki name, and each name's outline.
   * @type {{ names: Record<string, string>, outlines: Record<string, string> } | null} */
  let outlines = $state.raw(null)
  /** Cut forms and positional host cuts across Sans and Serif (`custom-forms.json.gz`).
   * @type {{ forms?: Record<string, Record<string, { g: any[][][], from?: string, face?: string }>>, hosts?: Record<string, Record<string, Record<string, any[]>>>, aliases?: Record<string, string> } | null} */
  let cutForms = $state.raw(null)
  let outlinesSettled = $state(false)
  let cutsSettled = $state(false)
  const assetsReady = $derived(outlinesSettled && cutsSettled)
  /** Component-form folding table so variant forms (e.g. 水 / 氵 / ⺡) match alike. */
  const forms = readForms(formsRaw)
  /** @typedef {import('../src/svelte/strokes.js').StrokeRecord} StrokeRecord */
  /** @type {Map<string, StrokeRecord> | null} */
  let hanRecords = $state.raw(null)
  /** @type {Map<string, StrokeRecord> | null} */
  let partRecords = $state.raw(null)
  /** @type {Map<string, string[]> | null} */
  let paletteOrders = $state.raw(null)
  /** @type {Map<string, string[]> | null} */
  let characterOrders = $state.raw(null)
  const strokeOrders = $derived.by(() => {
    if (!paletteOrders && !characterOrders) return null
    if (!paletteOrders) return characterOrders
    if (!characterOrders) return paletteOrders
    const merged = new Map(characterOrders)
    for (const [key, value] of paletteOrders) if (!merged.has(key)) merged.set(key, value)
    return merged
  })
  let ordersLoading = false
  let ordersFailed = $state(false)
  function readOrders() {
    if ((paletteOrders && characterOrders) || ordersLoading) return
    ordersLoading = true
    ordersFailed = false
    let remaining = 2
    const done = () => {
      remaining -= 1
      if (remaining <= 0) {
        ordersLoading = false
        if (!paletteOrders && !characterOrders) ordersFailed = true
      }
    }
    loadStrokeOrders().then(found => { paletteOrders = found; done() }, done)
    loadCharacterStrokeOrders().then(found => { characterOrders = found; done() }, done)
  }
  /** A gzipped JSON file; the dev server may hand it over already decoded. @param {string} url */
  async function read(url) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(String(response.status))
    const bytes = new Uint8Array(await response.arrayBuffer())
    const text = bytes[0] === 0x1f && bytes[1] === 0x8b
      ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
      : new TextDecoder().decode(bytes)
    return JSON.parse(text)
  }
  /** Lazy-loaded bundled component-forms fallback and PartIcon component, kept off the initial bundle. */
  /** @type {typeof import('@han-compose/composer/component-forms').componentDrawing | null} */
  let bundledDrawing = $state.raw(null)
  /** @type {typeof import('../src/svelte/IdsPartIcon.svelte').default | null} */
  let PartIcon = $state.raw(null)
  let composerExtrasStarted = false
  function loadComposerExtras() {
    if (composerExtrasStarted) return
    composerExtrasStarted = true
    import('@han-compose/composer/component-forms').then(mod => {
      if (cutForms) mod.addCutForms(cutForms)
      bundledDrawing = mod.componentDrawing
    }, () => {})
    import('../src/svelte/IdsPartIcon.svelte').then(mod => {
      PartIcon = mod.default
    }, () => {})
  }
  onMount(() => {
    read(dataUrl).then(data => { doc = data }, () => { failed = true })
    // The table reads without the outlines; a form then shows what the composer draws, or nothing.
    read(outlinesUrl).then(data => { outlines = data }, () => {}).finally(() => { outlinesSettled = true })
    const cutUrl = engineOutlines['custom-forms.json.gz']
    if (cutUrl) read(cutUrl).then(data => { cutForms = data }, () => {}).finally(() => { cutsSettled = true })
    else cutsSettled = true
    loadStrokeRecords().then(found => { hanRecords = found }, () => {})
    fetch(partsUrl).then(response => response.ok ? response.json() : null).then(data => {
      if (!data?.parts) return
      /** @type {Map<string, StrokeRecord>} */
      const map = new Map()
      for (const row of data.parts) {
        if (typeof row[0] === 'string' && (row[2] != null || row[4] != null)) {
          map.set(row[0], { strokes: row[2] ?? null, first: row[4] ?? null })
        }
      }
      partRecords = map
    }, () => {})
    if (order) readOrders()
  })
  $effect(() => {
    if (assetsReady) loadComposerExtras()
  })
  const custom = $derived(doc ? createCustomComponents(doc) : null)

  /** Reader-added pairs, shown beside the form either side names. @type {{ a: string, b: string, note: string }[]} */
  const stored = load('equivalences', [])
  let mine = $state(Array.isArray(stored)
    ? stored.filter(row => row && typeof row.a === 'string' && typeof row.b === 'string' && typeof row.note === 'string')
      .map(row => ({ a: row.a, b: row.b, note: row.note }))
    : [])
  $effect(() => save('equivalences', mine.length ? mine : undefined))
  const rows = $derived(doc ? formRows(doc, mine, { forms }) : [])
  const strokeMap = $derived(doc ? deriveFormStrokes(doc, { hanRecords, partRecords, orders: strokeOrders }) : new Map())

  // The query lives in the address, so a search can be linked to.
  const SOURCES = /** @type {const} */ (['all', 'babelstone', 'chise', 'zi-tools', 'unnamed', 'yours'])
  const STATUSES = /** @type {const} */ (['any', 'confirmed', 'candidate', 'editorial', 'none'])
  const SORTS = /** @type {const} */ (['id', 'uses', 'strokes'])
  /** The message each stroke key reads; the dictionary writes 點 as n. */
  const KEY_MESSAGE = /** @type {Record<string, string>} */ ({ h: 'h', s: 's', p: 'p', n: 'd', z: 'z' })
  /** @template {string} T @param {readonly T[]} list @param {string | null} value @returns {T} */
  const oneOf = (list, value) => list.find(item => item === value) ?? list[0]
  /** @param {string | null} raw @returns {number | 'tail' | 'unknown' | null} */
  function parseStrokesParam(raw) {
    if (!raw) return null
    if (raw === 'unknown') return 'unknown'
    if (raw === 'tail' || raw === `${STROKE_TAIL}+`) return 'tail'
    const n = Math.floor(Number(raw))
    return Number.isFinite(n) && n >= 1 && n < STROKE_TAIL ? n : null
  }
  let hashed = ''
  try { hashed = decodeURIComponent(location.hash.slice(1)) } catch { hashed = '' }
  let query = $state(params.get('q') ?? (/^X-\d+$/.test(hashed) ? hashed : ''))
  let order = $state((params.get('order') ?? '').toLowerCase().replace(/[^hspnz]/g, ''))
  let strokes = $state(parseStrokesParam(params.get('strokes')))
  let source = $state(oneOf(SOURCES, params.get('source')))
  let status = $state(oneOf(STATUSES, params.get('status')))
  let sort = $state(oneOf(SORTS, params.get('sort')))
  let page = $state(Math.max(1, Math.floor(Number(params.get('page'))) || 1))
  const PAGE = 50
  $effect(() => {
    const next = new URLSearchParams(location.search)
    const strokesText = strokes === null ? '' : strokes === 'tail' ? 'tail' : String(strokes)
    for (const [key, value, unset] of /** @type {[string, string, string][]} */ ([
      ['q', query.trim(), ''],
      ['order', order, ''],
      ['strokes', strokesText, ''],
      ['source', source, 'all'],
      ['status', status, 'any'],
      ['sort', sort, 'id'],
      ['page', String(page), '1'],
    ])) {
      if (value === unset) next.delete(key); else next.set(key, value)
    }
    const text = next.toString()
    history.replaceState(null, '', `${location.pathname}${text ? `?${text}` : ''}`)
  })
  const terms = $derived(querySummary(query))
  /** @param {Row} row @param {{ source?: (typeof SOURCES)[number], status?: (typeof STATUSES)[number], strokes?: number | 'tail' | 'unknown' | null, order?: string }} [over] */
  const rowMatches = (row, over = {}) => matches(row, terms, over.source ?? source, over.status ?? status, {
    forms,
    strokeInfo: strokeMap.get(row.id),
    strokes: over.strokes !== undefined ? over.strokes : strokes,
    order: over.order !== undefined ? over.order : order,
  })
  const counts = $derived.by(() => {
    /** @type {Record<string, number>} */
    const bySource = Object.fromEntries(SOURCES.map(one => [one, 0]))
    /** @type {Record<string, number>} */
    const byStatus = Object.fromEntries(STATUSES.map(one => [one, 0]))
    for (const row of rows) {
      if (!rowMatches(row, { source: 'all', status: 'any' })) continue
      const matchStatus = status === 'any' || row.status === status
      const matchSource = source === 'all' || (source === 'yours' ? row.yours.length > 0 : row.names.some(name => name.source === source))
      if (matchStatus) {
        bySource.all += 1
        if (row.yours.length) bySource.yours += 1
        const seen = new Set()
        for (const name of row.names) if (!seen.has(name.source)) { seen.add(name.source); bySource[name.source] += 1 }
      }
      if (matchSource) {
        byStatus.any += 1
        byStatus[row.status] += 1
      }
    }
    return { bySource, byStatus }
  })
  const baseRows = $derived(rows.filter(row => rowMatches(row, { order: '' })))
  const strokeNext = $derived(doc && strokeOrders ? nextFormStrokes(baseRows, strokeMap, order) : null)
  /** A key no form continues with stays focusable and does nothing. @param {string} letter */
  function typeStroke(letter) {
    readOrders()
    if (!strokeNext || strokeNext.has(letter)) from(() => { order += letter })
  }
  /** Keep the last typed strokes scrolled into view. @param {HTMLElement} node */
  const showEnd = node => { $effect(() => { node.scrollLeft = order ? node.scrollWidth : 0 }) }
  const strokeCounts = $derived.by(() => {
    const counts = new Set()
    let hasTail = false, hasUnknown = false
    for (const row of rows) {
      const n = strokeMap.get(row.id)?.strokes
      if (n == null) hasUnknown = true
      else if (n >= STROKE_TAIL) hasTail = true
      else counts.add(n)
    }
    return { chips: /** @type {number[]} */ ([...counts].sort((a, b) => a - b)), hasTail, hasUnknown }
  })
  const filtered = $derived.by(() => {
    const found = rows.filter(row => rowMatches(row))
    if (sort === 'uses') return [...found].sort((a, b) => b.uses - a.uses || a.number - b.number)
    if (sort === 'strokes') {
      return [...found].sort((a, b) => (strokeMap.get(a.id)?.strokes ?? Infinity) - (strokeMap.get(b.id)?.strokes ?? Infinity) || a.number - b.number)
    }
    if (order) {
      return [...found].sort((a, b) => (matchFormStrokeOrder(strokeMap.get(a.id), order) ?? Infinity) - (matchFormStrokeOrder(strokeMap.get(b.id), order) ?? Infinity) || a.number - b.number)
    }
    return found
  })
  const hasActiveFilters = $derived(Boolean(query.trim() || order || strokes !== null || source !== 'all' || status !== 'any'))
  const clearFilters = () => from(() => { query = ''; order = ''; strokes = null; source = 'all'; status = 'any' })
  const pages = $derived(Math.max(1, Math.ceil(filtered.length / PAGE)))
  const visible = $derived(filtered.slice((page - 1) * PAGE, page * PAGE))
  $effect(() => { if (doc && page > pages) page = pages })
  /** @param {() => void} change */
  const from = change => { change(); page = 1 }
  /** @param {string} id */
  const show = id => from(() => { query = id; order = ''; strokes = null; source = 'all'; status = 'any' })
  let opened = $state(/** @type {string | null} */ (null))
  /** Save a file the site serves, under its own name. @param {string} url @param {string} name */
  function download(url, name) {
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
  }
  // The table as files: one row per form in three formats, the ledger of identifiers, and the
  // whole record with the derived descriptions.
  const downloads = [
    { label: 'JSON', note: 'custom-forms.json', run: () => download(formsJsonUrl, 'custom-forms.json') },
    { label: 'TSV', note: 'custom-forms.tsv', run: () => download(formsTsvUrl, 'custom-forms.tsv') },
    { label: 'CSV', note: 'custom-forms.csv', run: () => download(formsCsvUrl, 'custom-forms.csv') },
    { separator: true },
    { label: 'custom-ids.tsv', run: () => download(ledgerUrl, 'custom-ids.tsv') },
    { label: 'custom-components.json.gz', run: () => download(dataUrl, 'custom-components.json.gz') },
  ]
  // The four ways a form is written here, each with where its notation is defined.
  const NOTATIONS = [
    { id: 'babelstone', sample: '{53}', where: 'BabelStone IDS.TXT, note 6', url: 'https://www.babelstone.co.uk/CJK/IDS.TXT' },
    { id: 'chise', sample: '&CDP-8964;', where: 'CHISE IDS', url: 'https://gitlab.chise.org/CHISE/ids' },
    { id: 'zi-tools', sample: '#(-𠃌㇉)', where: '白式 IDS §5 · zi.tools', url: 'https://nightfurysl2001.github.io/bai-ids/' },
    { id: 'form', sample: '&X-00053;', where: 'custom-ids.tsv', url: 'https://github.com/mkpoli/ids-input/blob/main/data/custom-ids.tsv' },
  ]

  // The drawings: the composer is asked for what draws a form, as the workshop's palette does.
  // The composer's drawer ends a drawing when another is asked for, so the rows ask one at a time.
  const FACES = /** @type {const} */ ([
    { key: 'sans', label: 'app.font.sans' },
    { key: 'serif', label: 'app.font.serif' },
    { key: 'woodblock', label: 'app.font.woodblock' },
    { key: 'fangsong', label: 'app.font.fangsong' },
    { key: 'regular', label: 'app.font.regular' },
    { key: 'pen-writing', label: 'app.font.pen-writing' },
  ])
  /** @type {Promise<typeof import('@han-compose/composer').composerPreview> | null} */
  let composerModule = null
  const loadComposer = () => (composerModule ??= import('@han-compose/composer').then(m => m.composerPreview))
  /** @param {string} style */
  function makeDrawer(style) {
    /** @type {ReturnType<typeof import('@han-compose/composer').composerPreview> | null} */
    let preview = null
    return createIconDrawings(async (sequence, options) => {
      if (!preview) {
        const composerPreview = await loadComposer()
        const base = COMPOSER_BASES[/** @type {keyof typeof COMPOSER_BASES} */ (style)]
        preview = composerPreview({ base: readFrom(base), fontStyle: style, loaders: engineOutlines })
      }
      return preview(sequence, options)
    })
  }
  // Separate single-glyph and compound queues for Sans so a single code point (e.g. 㐄, 1.2 KB)
  // never waits behind a compound sequence downloading identity.json and layout.json.
  const sansSingle = makeDrawer('sans')
  const sansCompound = makeDrawer('sans')
  /** @param {string} sequence @param {{ signal?: AbortSignal }} [options] */
  const drawSans = (sequence, options) => ([...sequence].length === 1 ? sansSingle : sansCompound)(sequence, options)
  /** Lazy per-face drawers for the expanded multi-font comparison strip. @type {Map<string, ReturnType<typeof createIconDrawings>>} */
  const faceDrawers = new Map([['sans', sansCompound]])
  /** @param {string} style */
  const faceDrawer = style => {
    if (!faceDrawers.has(style)) faceDrawers.set(style, makeDrawer(style))
    return /** @type {ReturnType<typeof createIconDrawings>} */ (faceDrawers.get(style))
  }
  /** Cached async drawings for expanded rows, keyed by `${face}\0${row.id}`. @type {SvelteMap<string, { d: string, view: string, note?: string } | null>} */
  const faceDrawn = new SvelteMap()
  /**
   * Ordered fallback sequences for a face that has no static cut:
   * 1. A single-character / PUA drawing from `custom.drawable`.
   * 2. Real host subtractions (`row.subtractions`), tried in order until one cuts cleanly without `㇯` approximation.
   * 3. A multi-operator synthetic `custom.drawable` only when the form has no subtraction recipes.
   * @param {Row} row
   * @returns {{ sequence: string, remainder: boolean, note?: string }[]}
   */
  function fallbackSequencesOf(row) {
    /** @type {{ sequence: string, remainder: boolean, note?: string }[]} */
    const singles = []
    /** @type {{ sequence: string, remainder: boolean, note?: string }[]} */
    const synthetic = []
    const seen = new Set()
    const collect = (/** @type {string} */ candidate) => {
      if (!candidate || seen.has(candidate)) return
      const parsed = parse(candidate, { open: true })
      if (parsed.problem || parsed.tree === null || customsOf(parsed.tree).length) return
      seen.add(candidate)
      if ([...candidate].length === 1) singles.push({ sequence: candidate, remainder: false })
      else synthetic.push({ sequence: candidate, remainder: false })
    }
    collect(custom ? custom.drawable(row.shown) : row.shown)
    if (custom) {
      const byId = custom.drawable(`&${row.id};`)
      if (byId !== `&${row.id};`) collect(byId)
    }
    const subtractions = row.subtractions.map(sequence => ({ sequence, remainder: true, note: sequence }))
    return [...singles, ...subtractions, ...(subtractions.length ? [] : synthetic)]
  }
  /**
   * Static (instant) outline for `row` in `face`, from `custom-forms.json.gz` or bundled component forms.
   * @param {Row} row @param {string} face
   * @returns {{ d: string, view: string, note: string } | null}
   */
  function staticFaceOf(row, face) {
    const keys = [`&${row.id};`, ...row.names.map(name => name.text)]
    for (const key of keys) {
      const canonical = cutForms?.forms?.[face]?.[key] ? key : cutForms?.aliases?.[key]
      const cut = canonical ? cutForms?.forms?.[face]?.[canonical] : null
      if (cut?.g) {
        const svg = formOutlineSvg(cut.g)
        if (svg) return { ...svg, note: [cut.face, cut.from].filter(Boolean).join(' · ') }
      }
      const bundled = bundledDrawing?.(key, face)
      if (bundled?.d) return { d: bundled.d, view: '0 0 1000 1000', note: key }
    }
    return null
  }
  /** @param {Row} row */
  function referenceVariantsOf(row) {
    /** @type {{ kind: 'outline' | 'chain', label: string, note: string, d: string, view: string }[]} */
    const refs = []
    const seen = new Set()
    for (const name of row.names) {
      const gw = outlines?.names[name.text]
      const d = gw === undefined ? undefined : outlines?.outlines[gw]
      if (gw && d && !seen.has(`gw:${gw}`)) {
        seen.add(`gw:${gw}`)
        refs.push({ kind: 'outline', label: 'GlyphWiki', note: gw, d, view: '0 0 200 200' })
      }
      if (name.source === 'zi-tools') {
        const cd = chainPath(name.text)
        if (cd && !seen.has(`ch:${name.text}`)) {
          seen.add(`ch:${name.text}`)
          refs.push({ kind: 'chain', label: 'zi.tools', note: name.text, d: cd, view: '0 0 1000 1000' })
        }
      }
    }
    return refs
  }
  // When a row is opened, draw any face that has no static cut by trying its fallback sequences in order.
  $effect(() => {
    const id = opened
    if (!id) return
    const row = rows.find(item => item.id === id)
    if (!row) return
    const candidates = fallbackSequencesOf(row)
    if (!candidates.length) return
    for (const face of FACES) {
      if (staticFaceOf(row, face.key)) continue
      const key = `${face.key}\0${row.id}`
      if (faceDrawn.has(key)) continue
      untrack(() => {
        faceDrawn.set(key, null)
        ;(async () => {
          const draw = face.key === 'sans' ? drawSans : faceDrawer(face.key)
          for (const candidate of candidates) {
            try {
              const drawn = await draw(candidate.sequence)
              if (!drawn?.d) continue
              if (candidate.remainder && drawn.approximate?.includes('㇯')) continue
              const view = candidate.remainder && drawn.parts?.length ? viewOf(drawn.parts) : '0 0 1000 1000'
              faceDrawn.set(key, { d: drawn.d, view, note: candidate.note })
              return
            } catch {}
          }
        })()
      })
    }
  })
  /** What the composer could not draw, so the row shows the next thing it has. */
  const undrawn = new SvelteSet()
  /** @param {string} sequence @param {{ signal?: AbortSignal }} [options] */
  const icon = async (sequence, options) => {
    const drawn = await drawSans(sequence, options)
    if (!drawn && !options?.signal?.aborted) undrawn.add(sequence)
    return drawn
  }
  const adapter = $derived(/** @type {import('../src/adapter/types.js').IdsAdapter} */ (/** @type {unknown} */ ({
    icon, fontStyle: 'sans',
    drawable: async (/** @type {string} */ text, /** @type {import('../src/adapter/types.js').DrawableOptions} */ options = {}) => custom?.drawableLeaves(text, options) ?? { text, leaves: [] },
  })))
  // A form drawn as what is left of a character (㇯碌石): the subtraction is drawn as written, not
  // as the form it names, and only where the composer takes the part out of the character's own
  // description; a part it could only cut out by laying it over the character is no drawing. What
  // is left keeps its place in the character, so the cell shows the square around its ink.
  /** @type {SvelteMap<string, { d: string, view: string } | null>} */
  const remains = new SvelteMap()
  /** The square around the drawn parts, a little larger, as a viewBox. @param {{ box: number[] }[]} parts */
  function viewOf(parts) {
    const x0 = Math.min(...parts.map(part => part.box[0])), y0 = Math.min(...parts.map(part => part.box[1]))
    const x1 = Math.max(...parts.map(part => part.box[0] + part.box[2])), y1 = Math.max(...parts.map(part => part.box[1] + part.box[3]))
    const side = Math.max(x1 - x0, y1 - y0) * 1.16
    return `${(x0 + x1 - side) / 2} ${(y0 + y1 - side) / 2} ${side} ${side}`
  }
  /** Plain non-reactive set of in-flight remainder draws so bookkeeping never retriggers the effect. */
  const remainderPending = new Set()
  /** @param {string} sequence @param {AbortSignal} signal */
  async function drawRemainder(sequence, signal) {
    remainderPending.add(sequence)
    try {
      const drawn = await drawSans(sequence, { signal })
      if (signal.aborted) return
      if (drawn?.parts?.length && !drawn.approximate?.includes('㇯')) { remains.set(sequence, { d: drawn.d, view: viewOf(drawn.parts) }); return }
      remains.set(sequence, null)
      undrawn.add(sequence)
    } finally {
      remainderPending.delete(sequence)
    }
  }
  const visibleGlyphs = $derived(visible.map(row => glyphOf(row)))
  // The rows on the page ask for theirs once static cuts and outlines have settled; leaving the
  // page aborts pending requests so they do not hold up the next page.
  $effect(() => {
    if (!assetsReady) return
    const controller = new AbortController()
    for (const glyph of visibleGlyphs) {
      if (glyph?.kind !== 'remainder') continue
      const sequence = glyph.sequence
      if (remainderPending.has(sequence) || untrack(() => remains.has(sequence))) continue
      untrack(() => { drawRemainder(sequence, controller.signal) })
    }
    return () => controller.abort()
  })
  /**
   * What stands for a form in the table, the first that there is: this project's cut of a numbered
   * component, GlyphWiki's glyph of a CHISE entity, a chain's own line, what the composer draws of
   * its equivalent, what it leaves of a character the form is part of, or nothing.
   * @param {Row} row
   * @returns {{ kind: 'composed' | 'remainder', sequence: string } | { kind: 'cut', d: string, view: string, from: string } | { kind: 'outline', d: string, from: string } | { kind: 'chain', d: string } | null}
   */
  function glyphOf(row) {
    const keys = [`&${row.id};`, ...row.names.map(name => name.text)]
    for (const key of keys) {
      const canonical = cutForms?.forms?.sans?.[key] ? key : cutForms?.aliases?.[key]
      const formCut = canonical ? cutForms?.forms?.sans?.[canonical] : null
      if (formCut?.g) {
        const svg = formOutlineSvg(formCut.g)
        if (svg) return { kind: 'cut', d: svg.d, view: svg.view, from: [formCut.face, formCut.from].filter(Boolean).join(' · ') }
      }
    }
    const cut = bundledDrawing ? row.names.find(name => name.source === 'babelstone' && bundledDrawing?.(name.text, 'sans')) : undefined
    if (cut) return { kind: 'composed', sequence: cut.text }
    for (const name of row.names) {
      const from = outlines?.names[name.text], d = from === undefined ? undefined : outlines?.outlines[from]
      if (from !== undefined && d) return { kind: 'outline', d, from }
    }
    // A chain is shown as its own line: it is there at once, and says what the chain writes.
    for (const name of row.names) {
      const d = name.source === 'zi-tools' ? chainPath(name.text) : null
      if (d) return { kind: 'chain', d }
    }
    // Wait for static cuts and GlyphWiki outlines before queuing composer fallbacks, so rows with
    // static glyphs never flood the composer queue.
    if (!assetsReady) return null
    const text = custom ? custom.drawable(row.shown) : row.shown
    const read = parse(text, { open: true })
    if (!read.problem && read.tree !== null && !customsOf(read.tree).length && !undrawn.has(text)) return { kind: 'composed', sequence: row.shown }
    const left = row.subtractions.find(written => !undrawn.has(written))
    return left ? { kind: 'remainder', sequence: left } : null
  }
  /** @param {string} cid */
  const shortName = cid => cid.replace(/^(?:chise|bsp|ucs):/, '')

  let form = $state({ a: '', b: '', note: '' })
  let formError = $state('')
  /** @param {SubmitEvent} event */
  function add(event) {
    event.preventDefault()
    const pair = parsePair(form.a, form.b)
    if (!pair) { formError = parseSide(form.a) && parseSide(form.b) ? t('appendix.form.same') : t('appendix.form.invalid'); return }
    const [one, two] = pair
    if (mine.some(row => row.a === one && row.b === two)) { formError = t('appendix.form.exists'); return }
    mine = [...mine, { a: one, b: two, note: form.note.trim() }]
    form = { a: '', b: '', note: '' }
    formError = ''
  }
  /** @param {string} a @param {string} b */
  function remove(a, b) { mine = mine.filter(row => row.a !== a || row.b !== b) }

  function exportMine() {
    const data = JSON.stringify({ format: 'ids-input/equivalences-mine', version: 1, rows: mine }, null, 1)
    const url = URL.createObjectURL(new Blob([`${data}\n`], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'ids-equivalences-mine.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  /** @param {Event} event */
  async function importMine(event) {
    const input = /** @type {HTMLInputElement} */ (event.currentTarget)
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const merged = new Map(mine.map(row => [`${row.a}\0${row.b}`, row]))
      for (const row of importPairs(JSON.parse(await file.text()))) merged.set(`${row.a}\0${row.b}`, row)
      mine = [...merged.values()]
      formError = ''
    } catch { formError = t('appendix.importFailed') }
  }
</script>

{#snippet written(/** @type {string} */ text, /** @type {string | undefined} */ own)}
  <span class="name" lang="ja">{#each segments(text, name => custom?.form(name)?.id) as run, at (at)}{#if !run.source}{run.text}{:else if run.id && run.id !== own}<a class="part" data-source={run.source} href={`?q=${run.id}`} title={run.id} onclick={event => { event.preventDefault(); show(/** @type {string} */ (run.id)) }}>{run.text}</a>{:else}<span class="part" data-source={run.source}>{run.text}</span>{/if}{/each}</span>
{/snippet}

{#snippet mark(/** @type {string} */ status, /** @type {boolean} */ worded)}
  <span class="status" data-status={status} title={worded ? undefined : t(`appendix.status.${status}`)}>
    {#if status === 'confirmed'}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" /></svg>{:else if status === 'candidate' && !worded}<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.2" /></svg>{/if}
    {#if worded}{t(`appendix.status.${status}`)}{:else}<span class="ui-visually-hidden">{t(`appendix.status.${status}`)}</span>{/if}
  </span>
{/snippet}

<div class="page">
  <PageHeader page="unencoded" title={t('appendix.title')} {t} bind:locale links={[{ href: './ids-databases.html', label: t('app.idsDatabases') }]} />

  <main>
    <section class="notations" aria-label={t('appendix.notations')}>
      {#each NOTATIONS as one (one.id)}
        <article>
          <code class="part" data-source={one.id} lang="ja">{one.sample}</code>
          <a href={one.url} target="_blank" rel="noreferrer">{one.where}</a>
          <p>{t(`appendix.notation.${one.id}`)}</p>
        </article>
      {/each}
    </section>

    <search class="controls" aria-label={t('appendix.search')}>
      <div class="controls-row primary">
        <div class="search">
          <label for="unencoded-search" class="ui-visually-hidden">{t('appendix.search')}</label>
          <input id="unencoded-search" class="ui-input" type="search" value={query} oninput={event => from(() => { query = event.currentTarget.value })} placeholder={t('appendix.search')} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
        </div>
        <div class="stroke-keys" role="group" aria-label={t('parts.order.label')}>
          {#each STROKE_KEYS as key (key.letter)}
            {@const label = t(`parts.first.${KEY_MESSAGE[key.letter]}`)}
            <button type="button" class="stroke-key" data-stroke={key.letter} title={label} aria-label={label}
              aria-disabled={Boolean(strokeNext && !strokeNext.has(key.letter)) || undefined}
              onpointerenter={readOrders} onfocus={readOrders} onclick={() => typeStroke(key.letter)}>{key.stroke}</button>
          {/each}
          <output class="stroke-typed" class:empty={!order} aria-label={t('parts.order.label')} {@attach showEnd}>{order ? [...order].map(letter => STROKE_KEYS.find(key => key.letter === letter)?.stroke).join('') : t('parts.order.label')}</output>
          <button type="button" class="stroke-backspace" aria-label={t('parts.order.backspace')} title={t('parts.order.backspace')}
            aria-disabled={!order || undefined} onclick={() => { if (order) from(() => { order = order.slice(0, -1) }) }}>←</button>
          <button type="button" class="stroke-clear" aria-label={t('parts.order.clear')} title={t('parts.order.clear')}
            aria-disabled={!order || undefined} onclick={() => { if (order) from(() => { order = '' }) }}>×</button>
        </div>
        <Segmented label={t('appendix.sortLabel')} value={sort} options={[{ value: 'id', label: t('appendix.sort.id') }, { value: 'uses', label: t('appendix.sort.uses') }, { value: 'strokes', label: t('appendix.sort.strokes') }]} onchange={value => from(() => { sort = oneOf(SORTS, value) })} />
        <span class="download"><Menu label={t('appendix.download')} icon="download" items={downloads} align="end" keyHints={false} compact /></span>
      </div>
      {#if doc && (strokeCounts.chips.length || strokeCounts.hasTail || strokeCounts.hasUnknown)}
        <div class="controls-row strokes-row" role="group" aria-label={t('parts.strokes')}>
          <span class="row-label">{t('parts.strokes')}</span>
          <button type="button" class="ui-chip stroke-chip" data-interactive aria-current={strokes === null} aria-pressed={strokes === null} onclick={() => from(() => { strokes = null })}>{t('ids.search.strokesAny')}</button>
          {#each strokeCounts.chips as value (value)}
            {@const label = t('parts.strokeCount', { count: value })}
            <button type="button" class="ui-chip stroke-chip" data-interactive aria-current={strokes === value} aria-pressed={strokes === value} title={label} aria-label={label} onclick={() => from(() => { strokes = strokes === value ? null : value })}>{t('parts.strokeChip', { count: value })}</button>
          {/each}
          {#if strokeCounts.hasTail}
            {@const tailLabel = t('parts.characters.fromStrokes', { count: STROKE_TAIL })}
            <button type="button" class="ui-chip stroke-chip" data-interactive aria-current={strokes === 'tail'} aria-pressed={strokes === 'tail'} title={tailLabel} aria-label={tailLabel} onclick={() => from(() => { strokes = strokes === 'tail' ? null : 'tail' })}>{STROKE_TAIL}+</button>
          {/if}
          {#if strokeCounts.hasUnknown}
            <button type="button" class="ui-chip stroke-chip" data-interactive aria-current={strokes === 'unknown'} aria-pressed={strokes === 'unknown'} title={t('parts.unknownStrokes')} aria-label={t('parts.unknownStrokes')} onclick={() => from(() => { strokes = strokes === 'unknown' ? null : 'unknown' })}>?</button>
          {/if}
        </div>
      {/if}
      <div class="controls-row">
        <div class="chips" role="group" aria-label={t('appendix.sourceLabel')}>
          {#each SOURCES as one (one)}
            <button type="button" class="ui-chip" data-interactive aria-current={source === one} aria-pressed={source === one} onclick={() => from(() => { source = one })}>{t(`appendix.source.${one}`)} <span class="n">{counts.bySource[one]}</span></button>
          {/each}
        </div>
        <div class="chips" role="group" aria-label={t('appendix.statusLabel')}>
          {#each STATUSES as one (one)}
            <button type="button" class="ui-chip" data-interactive aria-current={status === one} aria-pressed={status === one} onclick={() => from(() => { status = one })}>{t(`appendix.status.${one}`)} <span class="n">{counts.byStatus[one]}</span></button>
          {/each}
        </div>
        {#if hasActiveFilters}
          <button type="button" class="ui-button clear-filters" data-size="sm" onclick={clearFilters}>{t('sources.clear')}</button>
        {/if}
      </div>
      {#if order && ordersFailed}
        <p class="order-note" role="status">{t('parts.order.unavailable')} <button type="button" class="ui-button" data-size="sm" onclick={readOrders}>{t('parts.script.retry')}</button></p>
      {/if}
    </search>

    {#if failed}
      <p class="empty">{t('appendix.loadFailed')}</p>
    {:else if !doc}
      <p class="empty">{t('appendix.loading')}</p>
    {:else}
      <p class="count" aria-live="polite">{t('appendix.count', { count: filtered.length })}</p>
    {/if}

    {#if matchesTian(query)}
      <a class="ui-button" href={`./font-compare.html?lang=${locale}&set=tian`}>{t('fontCompare.title')} · {tianLabel}</a>
    {/if}
    {#if doc && filtered.length === 0}
      {#if !matchesTian(query)}<p class="empty">{t('appendix.empty')}</p>{/if}
    {:else if doc}
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('appendix.glyph')}</th>
              <th scope="col">{t('appendix.id')}</th>
              <th scope="col">{t('appendix.names')}</th>
              <th scope="col">{t('appendix.equivalent')}</th>
              <th scope="col" class="num">{t('parts.strokes')}</th>
              <th scope="col" class="num">{t('appendix.uses')}</th>
              <th scope="col" class="num">{t('appendix.derived')}</th>
            </tr>
          </thead>
          <tbody>
            {#each visible as row, index (row.id)}
              {@const glyph = visibleGlyphs[index]}
              {@const info = strokeMap.get(row.id)}
              <tr id={row.id} class:yours={row.yours.length > 0}>
                <td class="glyph">
                  <button type="button" class="glyph-btn" aria-expanded={opened === row.id} aria-label={row.id} onclick={() => { opened = opened === row.id ? null : row.id }}>
                    {#if glyph?.kind === 'composed' && PartIcon}<span class="drawn"><PartIcon sequence={glyph.sequence} {adapter} /></span>
                    {:else if glyph?.kind === 'composed'}<span class="dash">—</span>
                    {:else if glyph?.kind === 'cut'}<svg class="drawn" viewBox={glyph.view} role="img" aria-label={glyph.from}><title>{glyph.from}</title><path d={glyph.d} fill="currentColor" /></svg>
                    {:else if glyph?.kind === 'remainder'}{@const left = remains.get(glyph.sequence)}{#if left}<svg class="drawn" viewBox={left.view} role="img" aria-label={glyph.sequence}><path d={left.d} fill="currentColor" /></svg>{:else}<span class="dash">—</span>{/if}
                    {:else if glyph?.kind === 'outline'}<svg class="drawn" viewBox="0 0 200 200" role="img" aria-label={glyph.from}><title>GlyphWiki · {glyph.from}</title><path d={glyph.d} fill="currentColor" /></svg>
                    {:else if glyph?.kind === 'chain'}<svg class="drawn" viewBox="0 0 1000 1000" aria-hidden="true"><path d={glyph.d} fill="none" stroke="currentColor" stroke-width="64" stroke-linecap="round" stroke-linejoin="round" /></svg>
                    {:else}<span class="dash">—</span>{/if}
                  </button>
                </td>
                <td class="id">
                  <a href={`?q=${row.id}`} onclick={event => { event.preventDefault(); show(row.id) }}>{row.id}</a>
                  {@render mark(row.status, true)}
                </td>
                <td>
                  <ul class="names">
                    {#each row.names as name (name.text)}
                      <li><span class="tag" data-source={name.source}>{t(`appendix.source.${name.source}`)}</span>{@render written(name.text, row.id)}{#if name.description}<span class="desc" lang="ja">{name.description}</span>{/if}</li>
                    {/each}
                    {#if row.subtractions.length}
                      <li class="minus"><span class="tag">㇯</span>{#each row.subtractions.slice(0, 6) as one (one)}<span class="name" lang="ja">{one}</span>{/each}{#if row.subtractions.length > 6}<span class="by" title={row.subtractions.slice(6).join(' ')}>+{row.subtractions.length - 6}</span>{/if}</li>
                    {/if}
                    {#each row.of as other (other.id + other.relation)}
                      <li><span class="tag">{t(`appendix.relation.${other.relation}`)}</span><a class="name" href={`?q=${other.id}`} onclick={event => { event.preventDefault(); show(other.id) }}>{other.id}</a></li>
                    {/each}
                  </ul>
                </td>
                <td>
                  <ul class="equals">
                    {#each row.equivalents as item (item.in + item.text)}
                      <li>
                        <span class="tag" data-source={item.in}>{t(`appendix.source.${item.in}`)}</span>
                        {@render written(item.text, row.id)}
                        {@render mark(item.status, false)}
                        {#if item.count}<span class="by" lang="ja">{item.count} · {item.characters.join('')}</span>{/if}
                        {#if item.id && item.id !== row.id}<a class="link" href={`?q=${item.id}`} onclick={event => { event.preventDefault(); show(/** @type {string} */ (item.id)) }}>{item.id}</a>{/if}
                      </li>
                    {/each}
                    {#if row.character}
                      <li><span class="tag" data-source={row.character.in}>{t(`appendix.source.${row.character.in}`)}</span><span class="name" lang="ja">{row.character.text}</span><span class="tag" data-derived title={row.character.reason}>{t('appendix.status.editorial')}</span></li>
                    {/if}
                    {#each row.yours as pair (pair.other)}<!-- one line per other side: formRows joins the notes -->
                      <li><span class="tag">{t('appendix.yours')}</span><span class="name" lang="ja">{pair.other}</span>{#if pair.note}<span class="by">{pair.note}</span>{/if}</li>
                    {/each}
                  </ul>
                </td>
                <td class="num" data-label={t('parts.strokes')}>{info?.strokes ?? '—'}</td>
                <td class="num" data-label={t('appendix.uses')} title={row.usedIn}>{row.uses || '—'}</td>
                <td class="num" data-label={t('appendix.derived')}>
                  {#if row.derived.length}
                    <button type="button" class="ui-chip more" data-interactive aria-expanded={opened === row.id} aria-label={`${t('appendix.derived')} ${row.derived.length}`} onclick={() => { opened = opened === row.id ? null : row.id }}>{row.derived.length}</button>
                  {:else}—{/if}
                </td>
              </tr>
              {#if opened === row.id}
                {@const refs = referenceVariantsOf(row)}
                {@const posCuts = positionalCutsOf([`&${row.id};`, ...row.names.map(n => n.text)], cutForms)}
                <tr class="detail">
                  <td colspan="7">
                    <div class="variants" role="list">
                      {#each FACES as face (face.key)}
                        {@const stat = staticFaceOf(row, face.key)}
                        {@const dyn = !stat ? faceDrawn.get(`${face.key}\0${row.id}`) : null}
                        <div class="variant" role="listitem">
                          <div class="variant-glyph">
                            {#if stat}
                              <svg viewBox={stat.view} aria-hidden="true"><path d={stat.d} fill="currentColor" /></svg>
                            {:else if dyn}
                              <svg viewBox={dyn.view} aria-hidden="true"><path d={dyn.d} fill="currentColor" /></svg>
                            {:else}
                              <span class="dash">—</span>
                            {/if}
                          </div>
                          <span class="variant-face">{t(face.label)}</span>
                          {#if stat?.note || dyn?.note}<span class="variant-note" lang="ja">{stat?.note ?? dyn?.note}</span>{/if}
                        </div>
                      {/each}
                      {#each refs as ref (ref.label + ref.note)}
                        <div class="variant" role="listitem">
                          <div class="variant-glyph">
                            {#if ref.kind === 'chain'}
                              <svg viewBox={ref.view} aria-hidden="true"><path d={ref.d} fill="none" stroke="currentColor" stroke-width="64" stroke-linecap="round" stroke-linejoin="round" /></svg>
                            {:else}
                              <svg viewBox={ref.view} aria-hidden="true"><path d={ref.d} fill="currentColor" /></svg>
                            {/if}
                          </div>
                          <span class="variant-face">{ref.label}</span>
                          <span class="variant-note" lang="ja">{ref.note}</span>
                        </div>
                      {/each}
                    </div>
                    {#if posCuts.length}
                      <div class="pos-cuts" role="list">
                        {#each posCuts as item (`${item.style}:${item.place}:${item.host}`)}
                          <div class="pos-cut" role="listitem" title={`${t(`app.font.${item.style}`)} · ${item.place} · ${item.host}`}>
                            <svg viewBox={item.svg.view} aria-hidden="true"><path d={item.svg.d} fill="currentColor" /></svg>
                            <span class="pos-meta"><span class="tag">{t(`app.font.${item.style}`)}</span><span class="tag">{item.place}</span><span lang="ja">{item.host}</span></span>
                          </div>
                        {/each}
                      </div>
                    {/if}
                    {#if row.derived.length}
                      <ul class="derived">
                        {#each row.derived as one (one.char)}
                          <li>
                            <span class="char" lang="ja">{one.char}</span>
                            <ul class="spellings">
                              {#each one.spellings as spelling (spelling.in + spelling.text)}
                                <li>
                                  <span class="tag" data-source={spelling.in} data-derived={spelling.attested ? undefined : ''} title={spelling.attested ? undefined : `${t('appendix.derivedFrom')} ${spelling.of ?? ''}`}>{t(`appendix.source.${spelling.in}`)}</span>
                                  {@render written(spelling.text, row.id)}
                                  {#if !spelling.attested && spelling.status}{@render mark(spelling.status, false)}{/if}
                                </li>
                              {/each}
                            </ul>
                          </li>
                        {/each}
                      </ul>
                    {/if}
                  </td>
                </tr>
              {/if}
            {/each}
          </tbody>
        </table>
      </div>
      {#if pages > 1}
        <div class="pager">
          <button type="button" class="ui-button" data-size="sm" disabled={page <= 1} onclick={() => { page -= 1 }}>{t('appendix.prev')}</button>
          <span>{t('appendix.page', { page, pages })}</span>
          <button type="button" class="ui-button" data-size="sm" disabled={page >= pages} onclick={() => { page += 1 }}>{t('appendix.next')}</button>
        </div>
      {/if}
    {/if}

    {#if mine.length}
      <section class="mine" aria-labelledby="mine-title">
        <h2 id="mine-title">{t('appendix.mine')}</h2>
        <ul>
          {#each mine as pair (`${pair.a}\0${pair.b}`)}
            <li>
              <span class="pair-name">{shortName(pair.a)} ↔ {shortName(pair.b)}</span>
              {#if pair.note}<span class="pair-note">{pair.note}</span>{/if}
              <button type="button" class="remove" onclick={() => remove(pair.a, pair.b)} aria-label={t('appendix.remove')} title={t('appendix.remove')}>×</button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section class="add" aria-labelledby="add-title">
      <h2 id="add-title">{t('appendix.form.title')}</h2>
      <form onsubmit={add}>
        <TextField label={t('appendix.sideOne')} bind:value={form.a} placeholder={'{7}'} autocomplete="off" spellcheck={false} mono />
        <TextField label={t('appendix.sideOther')} bind:value={form.b} placeholder={'&CDP-8BD0;'} autocomplete="off" spellcheck={false} mono />
        <div class="note-input"><TextField label={t('appendix.form.note')} bind:value={form.note} autocomplete="off" /></div>
        <button type="submit" class="ui-button" data-variant="primary">{t('appendix.form.add')}</button>
      </form>
      {#if formError}<p class="error" role="alert">{formError}</p>{/if}
      <div class="actions">
        <button type="button" class="ui-button" onclick={exportMine} disabled={mine.length === 0}>{t('appendix.export')}</button>
        <label class="ui-button import">{t('appendix.import')}<input type="file" accept="application/json,.json" onchange={importMine} /></label>
        <span class="hint">{t('appendix.form.hint')}</span>
      </div>
    </section>
  </main>
</div>

<style>
  .page{display:flex;flex-direction:column;min-height:100dvh}
  main{width:100%;max-width:1180px;margin:0 auto;padding:26px max(18px,env(safe-area-inset-right)) 64px max(18px,env(safe-area-inset-left))}
  .lead{max-width:70ch;margin:0 0 18px;color:var(--ui-color-ink-soft)}
  .notations{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:0 0 14px}
  .notations article{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-lg);background:var(--ui-color-surface)}
  .notations code{font-family:var(--ids-font),var(--ui-font-mono);font-size:18px;line-height:1.3}
  .notations a{font-size:12px;color:var(--ui-color-accent);text-decoration:none}
  .notations a:hover{text-decoration:underline}
  .notations p{margin:2px 0 0;font-size:12.5px;line-height:1.5;color:var(--ui-color-ink-muted)}
  .controls{position:sticky;top:58px;z-index:5;display:flex;flex-direction:column;gap:8px;padding:12px;margin:0 0 8px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-xl);background:color-mix(in srgb,var(--ui-color-canvas) 92%,transparent);backdrop-filter:blur(10px)}
  .controls-row{display:flex;gap:8px 10px;flex-wrap:wrap;align-items:center}
  .controls-row.primary{align-items:center}
  .search{flex:1 1 220px;max-width:340px}
  .search input{width:100%}
  .stroke-keys{display:flex;align-items:center;gap:3px;flex:1 1 260px;max-width:360px;min-width:0;height:34px;user-select:none}
  .stroke-key,.stroke-backspace,.stroke-clear{display:inline-flex;align-items:center;justify-content:center;flex:none;width:30px;height:34px;padding:0;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-md);background:var(--ui-color-surface);color:var(--ui-color-ink);cursor:pointer;line-height:1}
  .stroke-key{font-size:19px;font-family:"IDS Strokes",var(--ids-font),var(--ids-glyph-fallback),sans-serif}
  .stroke-backspace,.stroke-clear{font-size:15px;color:var(--ui-color-ink-muted)}
  .stroke-keys button[aria-disabled="true"]{cursor:default;opacity:.45}
  .stroke-key:not([aria-disabled="true"]):hover,.stroke-backspace:not([aria-disabled="true"]):hover,.stroke-clear:not([aria-disabled="true"]):hover{border-color:var(--ui-color-accent);background:var(--ui-color-accent-soft)}
  .stroke-keys button:focus-visible{outline:2px solid var(--ui-color-accent);outline-offset:1px}
  .stroke-typed{flex:1;min-width:0;height:34px;display:flex;align-items:center;padding:0 8px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-md);background:var(--ui-color-surface);overflow:hidden;white-space:nowrap;font:16px/1 "IDS Strokes",var(--ids-font),var(--ids-glyph-fallback),sans-serif;letter-spacing:1px;box-sizing:border-box}
  .stroke-typed.empty{font:12px/1 var(--ui-font-sans);letter-spacing:0;color:var(--ui-color-ink-muted)}
  .strokes-row{gap:4px}
  .row-label{font-size:11px;font-weight:600;color:var(--ui-color-ink-muted);margin-inline-end:4px;white-space:nowrap}
  .stroke-chip{min-inline-size:28px;min-block-size:26px;padding:2px 7px;justify-content:center;font-variant-numeric:tabular-nums}
  .download{margin-inline-start:auto}
  .clear-filters{margin-inline-start:auto}
  .order-note{margin:0;display:flex;align-items:center;gap:8px;font-size:12px;color:var(--ui-color-ink-muted)}
  .note-input{flex:1 1 240px}
  .import{position:relative;cursor:pointer}
  .chips{display:flex;gap:6px;flex-wrap:wrap}
  .n{margin-inline-start:4px;font-variant-numeric:tabular-nums;color:var(--ui-color-ink-muted)}
  .count{font-size:12px;color:var(--ui-color-ink-muted);margin:10px 0}
  .glyph-note{font-size:11.5px;color:var(--ui-color-ink-muted);margin:0 0 8px}
  .table-wrap{overflow-x:auto;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-lg)}
  table{border-collapse:collapse;width:100%;font-size:12.5px}
  th,td{padding:8px 10px;text-align:start;vertical-align:top;border-bottom:1px solid var(--ui-color-border)}
  th{font-size:11px;font-weight:600;color:var(--ui-color-ink-muted);white-space:nowrap;background:var(--ui-color-surface-sunken)}
  tbody tr:last-child td{border-bottom:0}
  tr.yours{background:color-mix(in srgb,var(--ui-color-accent-soft) 45%,transparent)}
  .glyph{color:var(--ui-color-ink)}
  .glyph-btn{display:inline-flex;align-items:center;justify-content:center;min-width:40px;min-height:40px;padding:3px;border:1px solid transparent;border-radius:var(--ui-radius-md);background:none;color:inherit;cursor:pointer}
  .glyph-btn:hover,.glyph-btn[aria-expanded="true"]{border-color:var(--ui-color-border);background:var(--ui-color-surface-sunken)}
  .variants{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
  .variant{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:86px;padding:8px 8px 6px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-md);background:var(--ui-color-surface)}
  .variant-glyph{width:46px;height:46px;display:flex;align-items:center;justify-content:center;color:var(--ui-color-ink)}
  .variant-glyph svg{width:44px;height:44px}
  .variant-face{font-size:11px;font-weight:600;color:var(--ui-color-ink-soft);white-space:nowrap}
  .variant-note{font-size:10px;color:var(--ui-color-ink-muted);max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pos-cuts{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
  .pos-cut{display:inline-flex;align-items:center;gap:6px;padding:4px 8px 4px 5px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-md);background:var(--ui-color-surface)}
  .pos-cut svg{width:28px;height:28px;flex:none;color:var(--ui-color-ink)}
  .pos-meta{display:inline-flex;align-items:center;gap:4px;font-size:12px}
  .drawn{display:block;font-size:34px;line-height:1}
  svg.drawn{width:34px;height:34px}
  .dash{color:var(--ui-color-ink-muted)}
  .id{white-space:nowrap}
  .id a,.link,a.name{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:var(--ui-color-accent);text-decoration:none}
  .id a:hover,.link:hover,a.name:hover{text-decoration:underline}
  .id .status{display:flex;margin-top:4px}
  .names,.equals,.derived{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px}
  .names li,.equals li,.derived li{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
  .tag{flex:none;padding:0 5px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-xs);font-size:10px;line-height:1.6;color:var(--ui-color-ink-muted);white-space:nowrap}
  .tag[data-source="babelstone"],.part[data-source="babelstone"]{color:light-dark(#8a4b00,#e0a458)}
  .tag[data-source="babelstone"]{border-color:currentColor}
  .tag[data-source="chise"],.part[data-source="chise"]{color:light-dark(#1f5fa8,#7fb2ee)}
  .tag[data-source="chise"]{border-color:currentColor}
  .tag[data-source="zi-tools"],.part[data-source="zi-tools"]{color:light-dark(#1d7044,#6fcf97)}
  .tag[data-source="zi-tools"]{border-color:currentColor}
  .part[data-source="form"]{color:var(--ui-color-accent)}
  a.part{text-decoration:underline dotted;text-underline-offset:4px}
  a.part:hover{text-decoration-style:solid}
  .by .name{font-size:inherit}
  .status{display:inline-flex;align-items:center;gap:3px;font-size:10px;color:var(--ui-color-ink-muted);white-space:nowrap}
  .status svg{width:13px;height:13px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .status[data-status="candidate"] svg{stroke-width:1.4;stroke-dasharray:2 2}
  .status[data-status="confirmed"],.status[data-status="verified"]{color:light-dark(#1d7044,#6fcf97)}
  .status[data-status="none"]{opacity:.7}
  .by{font-family:var(--ids-font),var(--ids-glyph-fallback);font-size:11px;color:var(--ui-color-ink-muted);overflow-wrap:anywhere}
  .num{text-align:end;white-space:nowrap;color:var(--ui-color-ink-muted);font-variant-numeric:tabular-nums}
  .detail td{background:var(--ui-color-surface-sunken)}
  .derived{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:10px 22px;align-items:start}
  .derived > li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0 10px;align-items:start}
  .spellings{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
  .spellings li{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
  /* A description no table writes itself, reached from another table's: its tag is dashed. */
  .tag[data-derived]{border-style:dashed}
  .minus .tag{font-family:var(--ids-font);font-size:13px;line-height:1.2}
  .minus{gap:4px 12px}
  .char{font-family:var(--ids-font);font-size:17px;line-height:1.2}
  .identity{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
  .name{font-family:var(--ids-font),ui-monospace,monospace;font-size:15px;line-height:1.3;overflow-wrap:anywhere}
  .scheme{font-size:10px;color:var(--ui-color-ink-muted);text-transform:uppercase;letter-spacing:.02em}
  .desc{flex-basis:100%;color:var(--ui-color-ink-muted);font-size:11.5px}
  .kind,.uses{color:var(--ui-color-ink-muted);white-space:nowrap}
  .remove{padding:0 5px;border:0;background:none;color:var(--ui-color-ink-muted);font-size:16px;line-height:1;cursor:pointer}
  .remove:hover{color:var(--ui-color-danger)}
  .pager{display:flex;align-items:center;gap:10px;justify-content:center;margin:12px 0;font-size:12px;color:var(--ui-color-ink-muted)}
  .mine{margin-top:22px;padding-top:14px;border-top:1px solid var(--ui-color-border)}
  .mine ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
  .mine li{display:flex;align-items:baseline;gap:8px;font-size:12.5px}
  .pair-name{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
  .pair-note{color:var(--ui-color-ink-muted);font-size:11.5px}
  .add{margin-top:26px;padding-top:18px;border-top:1px solid var(--ui-color-border)}
  h2{font-size:13px;margin:0 0 10px}
  form{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}
  .actions{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:10px;font-size:12px}
  .import input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
  .hint{color:var(--ui-color-ink-muted)}
  .error{color:var(--ui-color-danger);font-size:12px;margin:8px 0 0}
  .empty{color:var(--ui-color-ink-muted);margin:18px 0}
  @media (max-width:720px) {
    thead{display:none}
    table,tbody{display:block}
    tbody tr{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:6px 10px;padding:12px 10px;border-bottom:1px solid var(--ui-color-border)}
    tbody tr:last-child{border-bottom:0}
    tbody td{display:block;padding:0;border:0}
    td.glyph{grid-row:1 / 4}
    td.id{grid-column:2;grid-row:1 / 4}
    td:nth-child(3),td:nth-child(4){grid-column:1 / -1}
    td:nth-child(5){grid-column:3;grid-row:1}
    td:nth-child(6){grid-column:3;grid-row:2}
    td:nth-child(7){grid-column:3;grid-row:3}
    td.num::before{content:attr(data-label);margin-inline-end:6px;font-size:10px}
    tr.detail{display:block}
    .derived{grid-template-columns:minmax(0,1fr)}
    .search,.stroke-keys{flex-basis:100%;max-width:none}
    .controls{position:static}
  }
</style>
