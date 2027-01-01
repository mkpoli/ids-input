<script>
  // The IDS workshop: a tab for each description being edited, each its composed drawing, in a strip
  // below the toolbar; under it the input at the start (the sequence, the operators, where
  // parts come from), the tree and search in the middle, and the output at the end (the drawing, the
  // sequence, the character it encodes, its code points, export). File and Edit menus lead the toolbar;
  // the toolbar holds undo, redo, examples, sharing, the language, settings and sources; the tab
  // strip's + opens a blank tab and its chevron opens the templates and examples as starting points.
  // Embedded (`editor.html`), it is one description inside a host page: no tabs, no site chrome,
  // nothing kept between visits, and each change posted to the host instead of written into the address.
  import SiteSelect from './ui/SiteSelect.svelte'
  import { onMount, tick, untrack } from 'svelte'
  import { watchFallback } from '../src/svelte/fallback-font.js'
  import { IdsAlternatives, IdsCharacterInfo, IdsDidYouMean, IdsOperators, IdsPartTools, IdsPicker, IdsPreview, IdsRecombine, IdsSearch, IdsStructuralSearch, IdsSequence, IdsTree, IdsTreeList, OperatorIcon, createEditor, formatDialect, shortcut, translator } from '../src/svelte/index.js'
  import { APPROXIMATE, composableDescription } from '@han-compose/composer/compose'
  import { hasTangut } from '@han-compose/composer/tangut'
  import { composerPreview as composerAt } from '@han-compose/composer'
  import { variationSequences } from '@han-compose/composer/variants'
  import engineOutlines from 'ids-engine-outlines'
  import { FONT_STYLES } from '@han-compose/composer/font-mix'
  import { EMPTY_MARKS, OPERATORS, characterStrokes, componentQuery, describedCharacters, drawnText, idsLevels, isJurchen, isSelector, isShuishu, parse, selectorInfo, substituteSequences, crossedSequences, unalias } from '../src/core/index.js'
  import { loadStrokeRecords } from '../src/svelte/strokes.js'
  import { createDocumentSession, DOCUMENT_FACES, layerAtPath, sessionRecord, toSequence } from '../src/document/index.js'
  import { documentFile, readDocumentFile } from './lib/documents.js'
  import equivalencesUrl from '../data/ids-equivalences.json?url'
  import { workshopAdapter } from './lib/workshop-adapter.js'
  import { hasNonSealLeaf, replaceSealLeaf } from '../src/adapter/index.js'
  import variationOutlines from '../data/ucv-outlines.json.gz?url'
  import variationOutlinesSans from '../data/ucv-outlines-sans.json.gz?url'
  import { LOCALES, appMessages } from './lib/locales.js'
  import { EXAMPLES, EXAMPLE_GROUPS } from './lib/examples.js'
  import { encodedRcc, matchRcc, rccCode, rccUrl } from './lib/rcc.js'
  import { createIconDrawings } from './lib/icons.js'
  import { sharedWorker } from './lib/shared-worker.js'
  import ComposerWorker from '@han-compose/composer/worker?worker'
  import { createSampleDrawings } from './lib/sample-drawings.js'
  import { createDrawingOrder } from './lib/drawing-order.js'
  import { recognizeDrawing } from './lib/sketch-recognizer.js'
  import { COMPOSER_BASE, COMPOSER_BASES, readFrom } from './lib/composer.js'
  import { DESKTOP, SITE } from './lib/desktop.js'
  import { addressDocument, documentFrom, linkTo, sameShare, sequenceFrom, transformed } from './lib/share.js'
  import { makeTab, readActiveTab, readTabs, sameSequence, tabName, writeTabs } from './lib/tabs.js'
  import { readRecent, remember } from './lib/recent.js'
  import { openTabSession, syncTabSession } from './lib/document-state.js'
  import { applyTheme, storedTheme } from './lib/theme.js'
  import { load, save } from './lib/storage.js'
  import { columnWidths, MIN_INPUT, MIN_OUTPUT, storedWidth } from './lib/panels.js'
  import AboutDialog from './ui/AboutDialog.svelte'
  import SponsorDialog from './ui/SponsorDialog.svelte'
  import ExportPanel from './ui/ExportPanel.svelte'
  import AssimilationStrip from './ui/AssimilationStrip.svelte'
  import PartFills from './ui/PartFills.svelte'
  import FaceSample from './ui/FaceSample.svelte'
  import FontSwitch from './ui/FontSwitch.svelte'
  import TitleDialog from './ui/TitleDialog.svelte'
  import { download } from './lib/files.js'
  import Icon from './ui/Icon.svelte'
  import KeyHint from './ui/KeyHint.svelte'
  import Menu from './ui/Menu.svelte'
  import MenuBar from './ui/MenuBar.svelte'
  import MenuList from './ui/MenuList.svelte'
  import Dialog from './ui/Dialog.svelte'
  import LayerDialog from './ui/LayerDialog.svelte'
  import PreferencesDialog from './ui/PreferencesDialog.svelte'
  import ShareDialog from './ui/ShareDialog.svelte'
  import ReplacementDialog from './ui/ReplacementDialog.svelte'
  import ReportDialog from './ui/ReportDialog.svelte'
  import { reportEndpoint } from './lib/report-endpoint.js'
  import TabStrip from './ui/TabStrip.svelte'
  import Toast from './ui/Toast.svelte'
  import ColumnSplitter from './ui/ColumnSplitter.svelte'
  import ComponentLookup from './ui/ComponentLookup.svelte'
  import GlyphImageReader from './ui/GlyphImageReader.svelte'

  /** The BabelStone numbers' CHISE equivalents, for the palette's hover text. @type {Map<string, string[]>} */
  let equivalents = $state(new Map())
  /** The corpus's equivalence rows, kept so a change to the reader's list can rebuild the map.
   * @type {any[][]} */
  let equivalenceRows = $state([])
  const rebuildEquivalents = () => {
    const map = new Map()
    for (const [a, b, , , , , , status] of equivalenceRows) {
      if (!a.startsWith('bsp:') || status !== 'verified') continue
      const key = `{${a.slice(4)}}`
      const names = map.get(key) ?? []
      names.push(b.replace(/^chise:/, ''))
      map.set(key, names)
    }
    // A reader's own pairs from the appendix join the corpus ones; a pair without both a number
    // and a CHISE name has nothing to say on a numbered part.
    try {
      const stored = JSON.parse(localStorage.getItem('ids-input:equivalences') ?? '[]')
      for (const row of Array.isArray(stored) ? stored : []) {
        const sides = [String(row?.a ?? ''), String(row?.b ?? '')]
        const number = sides.map(side => /^bsp:(\d+)$/.exec(side)).find(Boolean)
        const entity = sides.map(side => /^chise:(.+)$/.exec(side)).find(Boolean)
        if (!number || !entity) continue
        const key = `{${number[1]}}`
        const names = map.get(key) ?? []
        if (!names.includes(entity[1])) names.push(entity[1])
        map.set(key, names)
      }
    } catch { /* A malformed stored list leaves the corpus pairs. */ }
    equivalents = map
  }
  onMount(async () => {
    try {
      const response = await fetch(equivalencesUrl)
      if (response.ok) equivalenceRows = (await response.json()).rows ?? []
    } catch { /* The palette works without the equivalents. */ }
    rebuildEquivalents()
    // The appendix writes the reader's list under this key; another tab's change reaches this one.
    const onStorage = (/** @type {StorageEvent} */ event) => { if (event.key === 'ids-input:equivalences') rebuildEquivalents() }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  })

  /** @type {{ embed?: boolean }} */
  let { embed = false } = $props()
  const params = new URLSearchParams(location.search)
  /** A preview over the export at `base`, read from wherever this build holds it. @param {Parameters<typeof composerAt>[0]} options */
  const composerPreview = options => {
    const draw = composerAt({ ...options, base: readFrom(options.base) })
    // The engine reads no variant identifier: a form one names is written as what draws it first,
    // for the tabs' icons and the layers as for the preview.
    return /** @type {typeof draw} */ (Object.assign(async (/** @type {string} */ sequence, /** @type {any} */ asking) =>
      draw(await drawnText(sequence, babel.formed, asking), asking), { warm: draw.warm }))
  }
  // What a share names: this page, or the published site for the desktop app, whose own address
  // opens nothing outside it.
  const shareFrom = DESKTOP ? new URL(SITE) : location
  const storedFace = load('font', 'sans')
  /** @type {'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing'} */
  let face = $state(DOCUMENT_FACES.includes(storedFace) ? storedFace : 'sans')
  $effect(() => save('font', face === 'sans' ? undefined : face))
  $effect(() => { document.documentElement.dataset.font = face })
  // The han-compose export the preview draws from; `?composer=`, VITE_COMPOSER_BASE or Preferences point it elsewhere.
  let composer = $state(params.get('composer') || load('composer', '') || '')
  const base = $derived(composer || import.meta.env.VITE_COMPOSER_BASE || COMPOSER_BASES[face] || COMPOSER_BASE)
  $effect(() => save('composer', params.get('composer') ? undefined : composer || undefined))
  // The description tables are three megabytes a drawing rarely reads, and on a slow line they share
  // it with the layout the drawing waits for. They load once the first drawing is shown, at once
  // when that drawing reads them, none is coming or the reader touches the page, and after ten
  // seconds whatever happened.
  let releaseTables = () => {}
  /** @type {Promise<void>} */
  const firstDrawing = new Promise(resolve => { releaseTables = resolve })
  onMount(() => {
    const bound = setTimeout(() => { releaseTables(); endSearchWait() }, 10_000)
    // A reader who types or clicks wants what they ask for, not the drawing first.
    const options = { capture: true, once: true }
    window.addEventListener('pointerdown', releaseTables, options)
    window.addEventListener('keydown', releaseTables, options)
    return () => {
      clearTimeout(bound)
      window.removeEventListener('pointerdown', releaseTables, options)
      window.removeEventListener('keydown', releaseTables, options)
    }
  })
  const dataAdapter = workshopAdapter({ after: firstDrawing })

  const operatorSet = new Set(OPERATORS.map(([op]) => op))
  /** The tables for a drawing that reads them: they stop waiting for it. */
  const tables = {
    encoded: (/** @type {Parameters<typeof dataAdapter.encoded>} */ ...asked) => { releaseTables(); return dataAdapter.encoded(...asked) },
    structure: (/** @type {Parameters<typeof dataAdapter.structure>} */ ...asked) => { releaseTables(); return dataAdapter.structure(...asked) },
  }
  // The first search reads the description tables, and the font switch's samples read six megabytes
  // of layout models: the samples wait for a first search under way, so the two do not share the line.
  let searching = 0, searched = false
  /** @type {(() => void)[]} */
  const afterSearch = []
  /** The samples wait no longer: a first search has answered, or has had its ten seconds. */
  const endSearchWait = () => {
    searched = true
    for (const start of afterSearch.splice(0)) start()
  }
  /** @template {(...asked: any[]) => Promise<any>} Search @param {Search} search @returns {Search} */
  const counted = search => /** @type {Search} */ (async (...asked) => {
    searching++
    try { return await search(...asked) } finally {
      searching--
      endSearchWait()
    }
  })
  /** @returns {Promise<void>} */
  const firstSearch = () => searched || !searching ? Promise.resolve() : new Promise(resolve => afterSearch.push(resolve))
  const babel = { ...dataAdapter, recognizeDrawing,
    findByIds: counted(dataAdapter.findByIds), findByStructure: counted(dataAdapter.findByStructure),
    findByUnknownStructure: counted(dataAdapter.findByUnknownStructure), findSimilar: counted(dataAdapter.findSimilar),
    findRecombined: counted(dataAdapter.findRecombined) }
  // Direct layer editing belongs to the active document tab.
  let adjusting = $state(false)
  let titleOpen = $state(false)
  /** @type {'input' | 'compose' | 'output'} */
  let phonePane = $state('input')
  const PHONE_PANES = /** @type {const} */ (['input', 'compose', 'output'])
  // The drawing at the full window, for a description too dense for the output column. A modal
  // dialog traps focus and keeps the workshop behind it inert; the browser restores focus on close.
  let large = $state(false)
  let largeDialog = $state(/** @type {HTMLDialogElement | null} */ (null))
  let largeButton = $state(/** @type {HTMLButtonElement | null} */ (null))
  $effect(() => {
    const dialog = largeDialog
    if (!dialog) return
    if (large && !dialog.open) dialog.showModal()
    else if (!large && dialog.open) dialog.close()
  })
  $effect(() => {
    if (!large) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = overflow }
  })
  let documentTick = $state(0)
  let scopes = $state(/** @type {import('../src/document/index.js').ScopeTree | null} */ (null))
  let slots = $state(/** @type {number[][]} */ ([]))
  const exportIncomplete = $derived.by(() => {
    const document = currentSession()?.document
    return Boolean((document && transformed(document.root, face) && !scopes) || (scopes && !scopes.complete))
  })
  const canExport = $derived(Boolean(!exportIncomplete && (scopes ?? drawing)))
  const separate = true
  /** @type {Map<string, ReturnType<typeof composerPreview>>} */
  const previews = new Map()
  // The outlines the engine draws without the export, as the page serves the package's `data/`: the
  // names the package reads, and the URL Vite gives each file it bundles. See `vite.config.js`.
  // The forms of the component variation lists that only an outline draws go to the engine as the
  // host's own outlines: drawn in Gothic for Sans, in Mincho for every other face.
  /** @param {'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing'} style */
  const bundlesFor = style => ({ ...engineOutlines, 'host/outlines.json.gz': style === 'sans' ? variationOutlinesSans : variationOutlines })
  /** @param {string} at @param {boolean} split @param {'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing'} style @param {string} [owner] A view whose drawings the others must not cancel. @param {boolean} [preferExport] @param {'matched' | 'native'} [styleRendition] */
  const previewAt = (at, split, style, owner = '', preferExport = false, styleRendition = 'matched') => {
    const key = `${at}\0${split ? '1' : '0'}\0${style}\0${owner}\0${preferExport ? '1' : '0'}\0${styleRendition}`
    if (!previews.has(key)) previews.set(key, composerPreview({ base: at, separate: split, fontStyle: style, rendition: styleRendition, preferExport, loaders: bundlesFor(style) }))
    return /** @type {ReturnType<typeof composerPreview>} */ (previews.get(key))
  }
  // The drawings demo/scripts/build-example-drawings.mjs prepares for this export, one per example.
  // At 2 MB they come as a chunk of their own, asked for at once and read when they arrive, so the
  // page draws without waiting for them.
  const EXAMPLE_SEQUENCES = new Set(EXAMPLES.map(example => example.sequence))
  // The character each example names, or none: what the corpus answers for the example's sequence
  // (tests/example-characters.test.js), known before the corpus has loaded.
  const EXAMPLE_CHARACTERS = new Map(EXAMPLES.map(example => [example.sequence, example.char]))
  let prepared = $state.raw(/** @type {Map<string, import('../src/adapter/types.js').Drawing>} */ (new Map()))
  const preparedReady = import('./lib/example-drawings.json')
    .then(({ default: data }) => { prepared = new Map(Object.entries(data.drawings).map(([sequence, entry]) => [sequence, entry.drawn])) })
    .catch(() => { /* Each example is composed instead. */ })
  // A card draws the path alone, so the other faces get a card-sized map instead of a second full
  // drawing set. A face's chunk arrives when that face is chosen; until then the Sans drawing stands
  // in. The panel's drawings already compose in the chosen face.
  const FACE_ART_LOADS = /** @type {const} */ ({
    serif: () => import('./lib/example-art-serif.json'),
    woodblock: () => import('./lib/example-art-woodblock.json'),
    regular: () => import('./lib/example-art-regular.json'),
    fangsong: () => import('./lib/example-art-fangsong.json'),
    'pen-writing': () => import('./lib/example-art-pen-writing.json'),
  })
  /** @typedef {{ d?: string, emoji?: { text: string, box: number[] }[] }} ExampleArt */
  let faceArt = $state.raw(/** @type {Map<string, Map<string, ExampleArt>>} */ (new Map()))
  /** @type {Set<string>} */
  const loadingFaceArt = new Set()
  /** @param {string} style */
  function loadFaceArt(style) {
    const load = FACE_ART_LOADS[/** @type {keyof typeof FACE_ART_LOADS} */ (style)]
    if (!load || faceArt.has(style) || loadingFaceArt.has(style)) return
    loadingFaceArt.add(style)
    load().then(({ default: data }) => {
      const next = new Map(faceArt)
      next.set(style, new Map(Object.entries(data.art)))
      faceArt = next
    }).catch(() => { /* The Sans drawing stands in. */ }).finally(() => loadingFaceArt.delete(style))
  }
  $effect(() => { const style = face; untrack(() => loadFaceArt(style)) })
  /** An example's prepared drawing once the chunk has arrived; null for any other sequence, or where
   *  the chunk failed. @param {string} sequence */
  const preparedFor = async sequence => {
    if (!EXAMPLE_SEQUENCES.has(sequence)) return null
    await preparedReady
    return prepared.get(sequence) ?? null
  }
  /** A sequence with an emoji, which a prepared drawing would ink as a path. @param {string} sequence */
  const hasEmoji = sequence => /\p{Emoji_Presentation}/u.test(sequence)
  /** @type {Map<string, ReturnType<typeof composerPreview>>} */
  const previewsWithExamples = new Map()
  /** A base as the composer's loader settles it: absolute, with a trailing slash on the path. @param {string} value */
  function exportUrl(value) {
    try {
      const url = new URL(value, location.href)
      if (!url.pathname.endsWith('/')) url.pathname += '/'
      return url.href
    } catch { return null }
  }
  const preparedBase = exportUrl(COMPOSER_BASE)
  /** The default export's preview: a prepared drawing for the composed view, else the composer. @param {boolean} split */
  function sansPreviewAt(split) {
    const composed = previewAt(COMPOSER_BASE, split, 'sans')
    return /** @type {ReturnType<typeof composerPreview>} */ (Object.assign(async (sequence, options) => {
      options?.signal?.throwIfAborted()
      if (!split && exportUrl(COMPOSER_BASE) === preparedBase) {
        const drawn = await preparedFor(sequence)
        options?.signal?.throwIfAborted()
        if (drawn && !hasEmoji(sequence)) return drawn
      }
      const adapted = split ? [] : await babel.overwrite?.(sequence).catch(() => []) ?? []
      for (const char of adapted) {
        if ([...char].length !== 1 || char === sequence) continue
        try { return await composed(char, options) } catch { /* compose the sequence */ }
      }
      return composed(sequence, options)
    }, {
      warm: (/** @type {string | undefined} */ sequence) => {
        if (split || sequence === undefined || !EXAMPLE_SEQUENCES.has(sequence)) composed.warm()
      },
    }))
  }
  /** A drawing's own error, not one that ends the attempt. @param {unknown} error */
  const stopping = error => error instanceof Error && ['AbortError', 'TooLargeError'].includes(error.name)
  /**
   * A face's preview: its own export, then the encoded character's glyph in that face, then the
   * default export. A sequence the face cannot compose still draws, and an example that names a
   * character draws that character when the face has it. @param {string} at @param {boolean} split
   * @param {'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing'} style
   * @param {string} [owner] A view with its own worker, so the editor's drawings do not cancel its own.
   * @param {boolean} [preferExport]
   * @param {'matched' | 'native'} [styleRendition]
   */
  function previewFor(at, split, style, owner = '', preferExport = false, styleRendition = 'matched') {
    const key = `${at}\0${split ? '1' : '0'}\0${style}\0${owner}\0${styleRendition}`
    const known = previewsWithExamples.get(key)
    if (known) return known
    const composed = previewAt(at, split, style, owner, preferExport, styleRendition)
    const serif = previewAt(COMPOSER_BASES.serif, split, 'serif', owner, preferExport)
    const sans = sansPreviewAt(split)
    const defaultFace = !owner && exportUrl(at) === preparedBase && style === 'sans'
    const draw = defaultFace ? sans : composed
    /** @type {ReturnType<typeof composerPreview>} */
    const preview = Object.assign(async (sequence, options) => {
      options?.signal?.throwIfAborted()
      // A description whose operator modifier narrows it to one character draws that character: the
      // layout ignores the crossing the modifier names.
      if (sequence.includes('[')) {
        const exact = await tables.encoded(sequence, { exact: true, signal: options?.signal }).catch(() => [])
        const [char] = exact
        if (exact.length === 1 && char !== undefined) return composed(char, { signal: options?.signal })
      }
      const adapted = split ? [] : await babel.overwrite?.(sequence).catch(() => []) ?? []
      for (const char of adapted) {
        if ([...char].length !== 1 || char === sequence) continue
        try { return await composed(char, options) } catch { /* compose the sequence */ }
      }
      // A description built on an operator the composer only approximates draws the character it
      // names: the layout has no crossing, subtraction or mirror to place. Descriptions of ordinary
      // parts keep the layout, and a modifier is left to the exact answer above, since the
      // modifier-free reading is only a guess.
      if (!sequence.includes('[') && APPROXIMATE.some(operator => sequence.includes(operator))) {
        // An example states the character it names, so it draws without waiting for the corpus.
        const [named] = EXAMPLE_CHARACTERS.has(sequence) ? [EXAMPLE_CHARACTERS.get(sequence) || undefined]
          : await tables.encoded(sequence).catch(() => [])
        if (named !== undefined && [...named].length === 1 && named !== sequence) {
          try { return await draw(named, options) } catch { /* compose it */ }
        }
      }
      try {
        const drawn = await draw(sequence, options)
        // A face whose font lacks a character, or whose cut fails, borrows the Serif drawing: Klee
        // One draws about ten thousand characters, TW-Kai lacks the extensions beyond B and G, and Nôm
        // Na Tống has no fallback font.
        const transplanted = drawn?.origins?.some(origin => origin.startsWith('transplant '))
        if ((style === 'regular' || style === 'pen-writing' || style === 'fangsong' || style === 'woodblock') && !split && (drawn?.missing?.length || transplanted)) {
          try { return { ...(await serif(sequence, options)), faceFallback: 'serif' } } catch { /* keep the face's own drawing */ }
        }
        return drawn
      } catch (error) {
        if (options?.signal?.aborted || stopping(error)) throw error
        // A description of an encoded character draws that character when the face has its glyph.
        const found = split ? [] : await tables.encoded(sequence).catch(() => [])
        for (const char of found) {
          if ([...char].length !== 1 || char === sequence) continue
          try { return await composed(char) } catch { /* the default export draws the sequence */ }
        }
        // A character the face has no glyph for is built from the description the adapter knows it
        // by, when every operator in it places its operands predictably. The drawing is marked so a
        // reader can see it was assembled rather than drawn.
        if ([...sequence].length === 1) {
          const described = await tables.structure(sequence).catch(() => [])
          for (const { text } of described) {
            if (text === sequence || !composableDescription(text)) continue
            try { return { ...(await composed(text, options)), composed: true } } catch { /* the default export draws it */ }
          }
        }
        if (defaultFace) throw error
        return { ...(await sans(sequence, options)), faceFallback: 'sans' }
      }

    }, {
      warm: (/** @type {string | undefined} */ sequence) => {
        if (split || sequence === undefined || !defaultFace || !EXAMPLE_SEQUENCES.has(sequence)) composed.warm()
      },
    })
    previewsWithExamples.set(key, preview)
    return preview
  }
  // The description being edited is drawn first: the tab icons and the font switch's samples wait
  // while it loads, so the other faces' exports and the icons' parts do not share its connection.
  let previewStep = $state(/** @type {'idle' | 'loading' | 'composed' | 'final' | 'failed' | 'capped' | 'unavailable'} */ ('idle'))
  const order = createDrawingOrder()
  // The samples read whole typefaces, so they wait for the icons too.
  const samplesOrder = createDrawingOrder()
  let previewLoading = false, iconsBusy = 0
  const holdSamples = () => samplesOrder.hold(previewLoading || iconsBusy > 0)
  $effect(() => {
    previewLoading = previewStep === 'loading'
    order.hold(previewLoading)
    holdSamples()
  })
  $effect(() => { if (previewStep !== 'loading') releaseTables() })
  // Tab icons need their own drawer so their requests cannot cancel the main preview.
  /** @type {Map<string, ReturnType<typeof createIconDrawings>>} */
  const iconDrawings = new Map()
  /** How many icons are in progress at once: a drawing mostly waits for files, one round after another. */
  const ICONS_AT_ONCE = 8
  const composerWorker = () => sharedWorker(() => new ComposerWorker())
  /** A face's drawer for tabs and the tree, falling back to the default export. @param {{ own: ReturnType<typeof sharedWorker>, sans: ReturnType<typeof sharedWorker> }} workers @param {string} at @param {'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing'} style @param {'matched' | 'native'} [styleRendition] */
  const drawerAt = (workers, at, style, styleRendition = 'matched') => {
    const composed = composerPreview({ base: at, fontStyle: style, worker: workers.own, rendition: styleRendition, loaders: bundlesFor(style) })
    if (exportUrl(at) === preparedBase && style === 'sans' && styleRendition === 'matched') return composed
    const sans = composerPreview({ base: COMPOSER_BASE, fontStyle: 'sans', worker: workers.sans, loaders: bundlesFor('sans') })
    return async (/** @type {string} */ sequence) => {
      const adapted = await babel.overwrite?.(sequence).catch(() => []) ?? []
      for (const char of adapted) {
        if ([...char].length !== 1 || char === sequence) continue
        try { return await composed(char) } catch { /* compose the sequence */ }
      }
      try { return await composed(sequence) } catch (error) {
        if (stopping(error)) throw error
        return await sans(sequence)
      }
    }
  }
  /** @param {string} at @param {'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing'} style @param {'matched' | 'native'} [styleRendition] */
  const iconsAt = (at, style, styleRendition = 'matched') => {
    const key = `${at}\0${style}\0${styleRendition}`
    if (!iconDrawings.has(key)) {
      // A prepared drawing needs no export: it is answered ahead of the composed icons' queue.
      const workers = { own: composerWorker(), sans: composerWorker() }
      const composed = createIconDrawings(Array.from({ length: ICONS_AT_ONCE }, () => drawerAt(workers, at, style, styleRendition)),
        { gate: order.run, grace: 1000, onbusy: busy => { iconsBusy += busy ? 1 : -1; holdSamples() } })
      iconDrawings.set(key, async (sequence, options) =>
        (style === 'sans' && styleRendition === 'matched' && exportUrl(at) === preparedBase && !hasEmoji(sequence) ? await preparedFor(sequence) : null) ?? composed(sequence, options))
    }
    return /** @type {ReturnType<typeof createIconDrawings>} */ (iconDrawings.get(key))
  }
  /** The six faces the switch names, each with its composer style and message key. @type {{ key: 'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing', style: 'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing', label: string }[]} */
  const FONT_FACES = [
    { key: 'sans', style: 'sans', label: 'app.font.sans' },
    { key: 'serif', style: 'serif', label: 'app.font.serif' },
    { key: 'woodblock', style: 'woodblock', label: 'app.font.woodblock' },
    { key: 'fangsong', style: 'fangsong', label: 'app.font.fangsong' },
    { key: 'regular', style: 'regular', label: 'app.font.regular' },
    { key: 'pen-writing', style: 'pen-writing', label: 'app.font.pen-writing' },
  ]
  /** The export a face's sample draws from, as the chosen face's preview does: one named in `?composer=`, the build or Preferences, else the face's own. @param {typeof FONT_FACES[number]['key']} key */
  const faceExport = key => composer || import.meta.env.VITE_COMPOSER_BASE || COMPOSER_BASES[key] || COMPOSER_BASE
  // The switch's samples, one drawer per face and export: a newer sequence replaces the drawing in
  // flight, and the toolbar and large view asking for one sequence share its answer.
  /** @type {Map<string, ReturnType<typeof createSampleDrawings>>} */
  const sampleDrawings = new Map()
  /** @param {typeof FONT_FACES[number]} option */
  const sampleDraw = option => {
    const at = faceExport(option.key), key = `${at}\0${option.style}`
    // An export named anew retires this face's drawer over the one before, and the drawing in it.
    for (const [oldKey, drawer] of sampleDrawings) {
      if (oldKey === key || !oldKey.endsWith(`\0${option.style}`)) continue
      drawer.cancel()
      sampleDrawings.delete(oldKey)
    }
    if (!sampleDrawings.has(key)) {
      const face = previewAt(at, separate, option.style, `switch-${option.key}`)
      const drawn = samplesOrder.after(face)
      const preview = async (/** @type {string} */ sequence, /** @type {{ signal?: AbortSignal }} */ options) => {
        await firstSearch()
        return drawn(sequence, options)
      }
      sampleDrawings.set(key, createSampleDrawings((sequence, { signal }) => preview(sequence, { signal })))
    }
    return /** @type {ReturnType<typeof createSampleDrawings>} */ (sampleDrawings.get(key))
  }
  const componentStyle = $derived(FONT_FACES.find(option => option.key === face)?.style ?? 'sans')
  // The blend the font mixer page keeps: with it on, the previews are drawn in that blend of the
  // six faces. The chosen face still names the text face and the layers' own adjustments.
  const WEIGHT_MIN = 65, WEIGHT_MAX = 150, WEIGHT_DEFAULT = 100
  /** @param {unknown} value */
  const clampWeight = value => Number.isFinite(Number(value))
    ? Math.min(WEIGHT_MAX, Math.max(WEIGHT_MIN, Math.round(Number(value))))
    : WEIGHT_DEFAULT
  let mixed = $state(load('font-mixed', false) === true)
  $effect(() => save('font-mixed', mixed || undefined))
  /** The shares and weight the mixer page saved, or an even blend. */
  const storedMix = () => {
    const kept = load('font-mix', null)
    const even = Object.fromEntries(FONT_STYLES.map(style => [style, 1]))
    const shares = FONT_STYLES.every(style => Number.isFinite(kept?.shares?.[style]) && kept.shares[style] >= 0) && FONT_STYLES.some(style => kept.shares[style] > 0)
      ? Object.fromEntries(FONT_STYLES.map(style => [style, kept.shares[style]])) : even
    const mixWeight = Number.isFinite(kept?.weight) ? Math.min(1.5, Math.max(0.65, kept.weight)) : 1
    return { shares, weight: mixWeight }
  }
  let mix = $state.raw(storedMix())
  let weight = $state(mixed ? clampWeight(mix.weight * 100) : clampWeight(load('font-weight', WEIGHT_DEFAULT)))
  $effect(() => { if (!mixed) save('font-weight', weight === WEIGHT_DEFAULT ? undefined : weight) })
  const weightFill = $derived(`${((weight - WEIGHT_MIN) / (WEIGHT_MAX - WEIGHT_MIN)) * 100}%`)
  const keepWeight = () => {
    if (!mixed) return
    const next = { shares: mix.shares, weight: weight / 100 }
    mix = next
    save('font-mix', next)
  }
  const resetWeight = () => {
    weight = WEIGHT_DEFAULT
    keepWeight()
  }
  onMount(() => {
    // The mixer page in another tab changes the blend.
    const reread = () => {
      const next = storedMix()
      if (JSON.stringify(next) !== JSON.stringify(mix)) {
        const weightChanged = next.weight !== mix.weight
        mix = next
        if (mixed && weightChanged) weight = clampWeight(next.weight * 100)
      }
    }
    const changed = (/** @type {StorageEvent} */ event) => { if (event.key === 'ids-input:font-mix') reread() }
    // Coming back from the mixer page in this tab restores the editor without a storage event.
    const shown = (/** @type {PageTransitionEvent} */ event) => { if (event.persisted) reread() }
    window.addEventListener('storage', changed)
    window.addEventListener('pageshow', shown)
    return () => { window.removeEventListener('storage', changed); window.removeEventListener('pageshow', shown) }
  })
  /** One composer of the blend per layout, export set, and style, whatever the shares or weight. @type {Map<string, ReturnType<typeof composerPreview>>} */
  const blenders = new Map()
  /** @param {boolean} split @param {string} at @param {'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing'} style */
  const blender = (split, at, style) => {
    const faceBases = Object.fromEntries(FONT_STYLES.map(s => [s, readFrom(faceExport(s))]))
    const key = `${split ? '1' : '0'}\0${at}\0${style}\0${JSON.stringify(faceBases)}`
    if (!blenders.has(key)) blenders.set(key, composerPreview({
      base: readFrom(at),
      faceBases,
      separate: split,
      fontStyle: style,
      loaders: bundlesFor(style),
    }))
    return /** @type {ReturnType<typeof composerPreview>} */ (blenders.get(key))
  }
  /** The last weighted or blended preview, cached by its mix parameters so dragging the weight
   *  slider reuses the same worker while letting IdsPreview refresh smoothly without remounting.
   *  @type {{ inner: unknown, split: boolean, at: string, style: string, key: string, preview: ReturnType<typeof composerPreview> } | null} */
  let blend = null
  /** A preview drawn in the current blend or stroke weight. The face's own preview draws what the
   *  blend cannot: a description the face resolves to a character it names, one with missing
   *  glyphs, and one whose faces split it into different parts, which the layers could not adjust.
   *  @param {ReturnType<typeof composerPreview>} inner @param {boolean} split @param {string} at
   *  @param {'sans' | 'serif' | 'woodblock' | 'regular' | 'fangsong' | 'pen-writing'} style
   *  @param {{ shares: Record<string, number>, weight: number }} currentMix */
  const blended = (inner, split, at, style, currentMix) => {
    const key = JSON.stringify(currentMix)
    if (blend && blend.inner === inner && blend.split === split && blend.at === at && blend.style === style && blend.key === key) return blend.preview
    const draw = blender(split, at, style)
    /** @type {ReturnType<typeof composerPreview>} */
    const preview = Object.assign(async (sequence, options) => {
      const indirect = sequence.includes('[') || APPROXIMATE.some(operator => sequence.includes(operator))
      const target = indirect
        ? (EXAMPLE_CHARACTERS.has(sequence) ? EXAMPLE_CHARACTERS.get(sequence) || undefined
            : (await tables.encoded(sequence).catch(() => []))[0])
        : sequence
      if (target && (!indirect || [...target].length === 1)) {
        try {
          const drawn = await draw(target, { ...options, mix: currentMix })
          if (!drawn?.missing?.length && (drawn?.parts?.length || !drawn?.d)) return drawn
        } catch (error) {
          if (options?.signal?.aborted || stopping(error)) throw error
        }
      }
      return inner(sequence, options)
    }, { warm: inner.warm })
    blend = { inner, split, at, style, key, preview }
    return preview
  }
  let rendition = $state(/** @type {'matched' | 'native'} */ ('matched'))
  const icons = $derived(iconsAt(base, componentStyle, rendition))
  // One function for each export, so a tree asks again only when the face changes.
  /** @type {Map<string, () => Promise<Map<string, string[]>>>} */
  const sequenceLists = new Map()
  /** @param {string} at */
  const sequencesAt = at => {
    if (!sequenceLists.has(at)) sequenceLists.set(at, () => variationSequences(readFrom(at)))
    return /** @type {() => Promise<Map<string, string[]>>} */ (sequenceLists.get(at))
  }
  const facePreview = $derived(previewFor(base, separate, componentStyle, '', false, rendition))
  const activeMix = $derived(mixed || weight !== WEIGHT_DEFAULT
    ? { shares: mixed ? mix.shares : { [componentStyle]: 1 }, weight: weight / 100 }
    : null)
  const adapter = $derived({ ...babel, preview: facePreview, icon: icons, fontStyle: componentStyle, variationSequences: sequencesAt(base) })
  const previewAdapter = $derived(activeMix
    ? { ...adapter, preview: blended(facePreview, separate, base, componentStyle, activeMix) }
    : adapter)
  const wanted = String(params.get('lang') ?? load('locale', null) ?? navigator.language ?? '')
  // A browser asking for Traditional Chinese names its region or script, never the catalogue's code.
  const traditional = /^zh-(?:Hant|TW|HK|MO)\b/i
  let locale = $state(LOCALES.find(([code]) => code === wanted)?.[0]
    ?? (traditional.test(wanted) ? 'zh-Hant' : undefined)
    ?? LOCALES.find(([code]) => wanted.startsWith(code.split('-')[0]))?.[0] ?? 'en')
  // A host's `?lang=` stays with the frame; the site keeps the reader's own language.
  $effect(() => { if (!embed) save('locale', locale) })
  $effect(() => { document.documentElement.lang = locale })
  const messages = $derived(LOCALES.find(([code]) => code === locale)?.[2])
  const t = $derived(translator({ ...appMessages('en'), ...messages, ...appMessages(locale) }, locale))
  const localeName = $derived(LOCALES.find(([code]) => code === locale)?.[1] ?? 'English')
  const localeItems = $derived(LOCALES.map(([code, name]) => ({ label: name, lang: code, checked: code === locale, run: () => { locale = code } })))

  /** @param {unknown} value */
  function clampSplit(value) {
    const n = Number(value)
    return Number.isFinite(n) ? Math.min(78, Math.max(35, Math.round(n * 10) / 10)) : 60
  }
  /** @param {PointerEvent} event */
  function splitStart(event) {
    const el = /** @type {HTMLElement} */ (event.currentTarget)
    resizing = true
    el.setPointerCapture(event.pointerId)
    event.preventDefault()
  }
  /** @param {PointerEvent} event */
  function splitMove(event) {
    if (!resizing || !middleEl) return
    const box = middleEl.getBoundingClientRect()
    split = clampSplit(((event.clientY - box.top) / box.height) * 100)
  }
  /** @param {PointerEvent} event */
  function splitEnd(event) {
    resizing = false
    const el = /** @type {HTMLElement} */ (event.currentTarget)
    if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId)
  }
  /** @param {KeyboardEvent} event */
  function splitKey(event) {
    const step = event.shiftKey ? 5 : 2
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      split = clampSplit(split + (event.key === 'ArrowUp' ? step : -step))
    } else if (event.key === 'Home') {
      event.preventDefault()
      split = 35
    } else if (event.key === 'End') {
      event.preventDefault()
      split = 78
    }
  }
  function splitReset() { split = 60 }
  /** @param {KeyboardEvent} event */
  function viewKey(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    view = view === 'shape' ? 'tree' : 'shape'
    queueMicrotask(() => /** @type {HTMLElement | null} */ (document.getElementById(`${view}-tab`))?.focus())
  }

  let theme = $state(storedTheme())
  const savedTint = load('tintMode', 'hover')
  /** @type {import('../src/svelte/editor.svelte.js').TintMode} */
  let tintMode = $state(savedTint === 'on' || savedTint === 'off' ? savedTint : 'hover')
  $effect(() => save('tintMode', tintMode === 'hover' ? undefined : tintMode))
  let keyHints = $state(load('keyHints', true))
  $effect(() => save('keyHints', keyHints ? undefined : false))
  let view = $state(load('view', 'shape'))
  $effect(() => save('view', view === 'shape' ? undefined : view))
  let exampleCards = $state(load('exampleCards', true))
  $effect(() => save('exampleCards', exampleCards ? undefined : false))
  // The share of the middle column given to the tree; the search takes the rest.
  let split = $state(clampSplit(load('split', 60)))
  /** @type {HTMLElement | null} */ let middleEl = $state(null)
  let resizing = false
  $effect(() => save('split', split === 60 ? undefined : split))

  let workWidth = $state(innerWidth)
  // The phone tabs stay in view under the toolbar, so what the toolbar and the tabs take is measured.
  let chromeHeight = $state(0), tabsHeight = $state(51)
  let inputWidth = $state(storedWidth(load('inputWidth', null)))
  let outputWidth = $state(storedWidth(load('outputWidth', null)))
  const columns = $derived(columnWidths(workWidth, inputWidth, outputWidth))
  $effect(() => save('inputWidth', inputWidth ?? undefined))
  $effect(() => save('outputWidth', outputWidth ?? undefined))
  /** Freeze the other column at its displayed width during a resize. @param {'input' | 'output'} side @param {number | null} width */
  function resizeColumn(side, width) {
    if (side === 'input') {
      if (width !== null && columns.desktop && columns.output !== (outputWidth ?? 400)) outputWidth = columns.output
      inputWidth = width
    } else {
      if (width !== null && columns.input !== (inputWidth ?? 380)) inputWidth = columns.input
      outputWidth = width
    }
  }

  const uid = $props.id()
  const editor = createEditor(() => ({ adapter, messages, locale, tintMode }))
  /** @type {'current' | 'component' | 'structure' | 'recombine'} */
  let searchMode = $state('current')
  const wholeComponentLookup = $derived(componentQuery(editor.whole))
  const searchQuery = $derived(editor.tree === null ? '' : editor.chosen === null || (editor.picked === null && wholeComponentLookup) ? editor.whole : editor.picked === null ? '' : editor.sequenceAt(editor.chosen))
  /** @type {HTMLElement | null} */
  let resultsPane = $state(null)
  $effect(() => { if (resultsPane) return watchFallback(resultsPane) })
  const componentLookup = $derived(componentQuery(searchQuery))
  /** @type {HTMLElement | null} */ let work = $state(null)
  /** @type {{ openStarter: (tab?: 'templates' | 'examples' | 'recent') => void, focusTab: () => void } | null} */ let tabStrip = $state(null)
  /** @type {HTMLInputElement | null} */ let slot = $state(null)
  /** @type {HTMLInputElement | null} */ let documentInput = $state(null)
  let fromText_ = $state('')
  /** @type {import('../src/adapter/types.js').Drawing | null} */
  let drawing = $state.raw(null)
  /** @type {NonNullable<import('../src/adapter/types.js').Drawing['emoji']> | null} */
  let emoji = $state.raw(null)
  /** @type {string | null} */
  let cut = $state.raw(null)
  /** @type {number | null} */
  let cutLeaf = $state.raw(null)
  /** @type {{ save: (format?: 'svg' | 'png') => Promise<void> } | undefined} */
  let exportPanel = $state()
  /** @type {HTMLButtonElement | null} */ let settingsButton = $state(null)

  // The tabs of the workspace: one description each, the open ones and the active one kept for the
  // next visit. A tab's tree and history wait in `states` while another tab is shown.
  // Embedded, only `?ids=` opens a sequence: the page's own path is no sequence, and there are no tabs to restore.
  const stored = embed ? [] : readTabs(), linkedDocument = embed ? null : documentFrom(location)
  const linked = embed ? params.get('ids') ?? '' : linkedDocument ? toSequence(linkedDocument.root) : sequenceFrom(location)
  // Bring the old single-document autosave into the first tab on upgrade.
  if (!stored.length && !embed) {
    const previous = load('current', '')
    if (typeof previous === 'string' && previous) stored.push(makeTab(previous))
  }
  const keptTab = stored.find(tab => tab.id === readActiveTab())
  const linkedTab = linked ? stored.find(tab => sameSequence(tab.sequence, linked)
    && (!linkedDocument || sameShare(tab.document?.document, linkedDocument))) : undefined
  // A link opens its tab, or a tab of its own when none has it; of two tabs holding the same text,
  // the one kept active stays.
  const linkedRecord = linkedDocument ? sessionRecord(createDocumentSession(linkedDocument)) : undefined
  const fromLink = linked && !linkedTab ? makeTab(linked, linked, linkedRecord) : undefined
  const opening = stored.length ? [...stored, ...(fromLink ? [fromLink] : [])] : [fromLink ?? makeTab(linked || (embed ? '' : EXAMPLES[0].sequence))]
  const initial = fromLink ?? (keptTab && linked && keptTab.sequence === linked ? keptTab : linkedTab) ?? keptTab ?? opening[0]
  let tabs = $state(opening)
  let activeId = $state(initial.id)
  /** Tabs closed this session, oldest first, for reopening.
   * @typedef {{ tabs: { tab: import('./lib/tabs.js').Tab, at: number, state?: ReturnType<typeof editor.snapshot> }[], active: string | null, fresh?: string }} ClosedGroup
   * @type {ClosedGroup[]} */
  let closedGroups = $state.raw([])
  // Sequences opened in this browser, newest first, for File -> Recent.
  let recents = $state(readRecent())
  if (linked && !embed) recents = remember(linked, linkedRecord)
  const activeTab = $derived(/** @type {import('./lib/tabs.js').Tab} */ (tabs.find(tab => tab.id === activeId) ?? tabs[0]))
  /** @type {Map<string, ReturnType<typeof editor.snapshot>>} */
  const states = new Map()
  /** @type {Map<string, ReturnType<typeof openTabSession>>} */
  const sessions = new Map()
  /** @param {import('./lib/tabs.js').Tab} tab */
  function sessionFor(tab) {
    let session = sessions.get(tab.id)
    if (!session) { session = openTabSession(tab); sessions.set(tab.id, session) }
    return session
  }
  /** Reconcile the active editor tree into `tab`'s document. @param {import('./lib/tabs.js').Tab} tab */
  function keepTabSession(tab) {
    try { tab.document = syncTabSession(sessionFor(tab), editor.tree ?? null); documentTick++ } catch { /* A malformed tree keeps the last document. */ }
  }
  editor.reset(initial.sequence)
  keepTabSession(initial)
  function resetChosen() {
    const tab = current()
    if (!tab || !editor.chosen) return
    const session = sessionFor(tab)
    const node = layerAtPath(session.document.root, editor.chosen)
    if (!node) return
    session.clearTransform(node.id, { face })
    layerChanged()
  }
  /** Whether the output drawing can be adjusted. */
  const canAdjust = $derived(Boolean((drawing || scopes) && !drawing?.cut))
  /** Start direct editing from a double-click on the drawing. @param {MouseEvent} event */
  function startAdjust(event) {
    if (embed) return
    if (adjusting || !canAdjust) return
    // Only the drawing box starts it; the toolbar and the caption keep their own double-click.
    if (!(event.target instanceof Element) || !event.target.closest('.ids-preview-large')) return
    adjusting = true
  }
  // The address starts on the tab shown, as it does after every change; a host page hears of it.
  if (embed) syncAddress()
  else history.replaceState(null, '', linkTo(editor.draft, location, addressDocument(sessionFor(initial).document)))
  // Each change stays in its tab and is written into the address, so the link opens it; the tabs
  // and the active one are kept at the same time, a keystroke at a time.
  $effect(() => editor.listen(text => {
    const tab = tabs.find(tab => tab.id === activeId)
    if (tab) {
      tab.sequence = text
      tab.whole = editor.tree === null ? '' : editor.whole
      keepTabSession(tab)
    }
    // Any later edit spends the note of a close, even text the editor cannot read.
    if (toast?.run) toast = null
    store()
    syncAddress()
  }))
  untrack(store)

  // A note at the foot of the page, with Undo after a change that threw something away.
  /** @type {{ id: number, text: string, action?: string, run?: () => void, duration?: number, close?: boolean } | null} */
  let toast = $state(null)
  let notes = 0
  /** @param {string} text */
  const note = text => { toast = { id: ++notes, text } }
  // Its Undo takes back that change only: any later change takes the note away.
  $effect(() => {
    const change = editor.change
    untrack(() => {
      if (change?.destructive && !change.undone) toast = { id: ++notes, text: change.label, action: t('ids.undo.label'), run: () => editor.undo() }
      else if (change && toast?.run) toast = null
    })
  })

  // The output: the encoded characters the whole sequence describes, and its code points.
  let encoded = $state(/** @type {string[]} */ ([]))
  /** @type {'idle' | 'ok' | 'error'} */
  let encodedState = $state('idle')
  $effect(() => {
    const text = editor.tree === null ? '' : editor.whole, ask = adapter.encoded
    const example = EXAMPLES.find(example => example.sequence === text)
    const known = example?.char ? [example.char] : []
    encoded = known
    // An example that names a standard and no character is a form the project reads as unencoded;
    // the index's reading of the same IDS does not override it.
    if (!editor.usable || !text || !ask || example?.standard && !example.char) { encodedState = 'ok'; return }
    encodedState = 'idle'
    let live = true
    ask(text).then(
      found => { if (live) { encoded = [...new Set([...known, ...found])]; encodedState = 'ok' } },
      () => { if (live) encodedState = 'error' },
    )
    return () => { live = false }
  })
  // The character the tree describes, with its components read as the characters they spell, so a
  // level 2 UCV entry such as 東/柬 still holds in 煉 opened to ⿰火⿻木日.
  let described = $state('')
  $effect(() => {
    const tree = editor.tree, ask = adapter.encoded
    if (encoded.length) { described = encoded[0]; return }
    described = ''
    if (!ask || tree === null || encodedState !== 'ok') return
    let live = true
    describedCharacters(tree, text => ask(text)).then(chars => { if (live) described = chars[0] ?? '' })
    return () => { live = false }
  })
  // A description written with a visual substitute names the character its canonical description
  // does: ⿰彳ヱ is ⿰彳𠀄, and that is 𭛝. The typed sequence stays as written; the character and
  // code point are shown beside it.
  let substituted = $state(/** @type {{ sequence: string, char: string } | null} */ (null))
  /** @type {'idle' | 'ok' | 'error'} */
  let substitutedState = $state('idle')
  $effect(() => {
    const text = editor.tree === null ? '' : editor.whole
    const ask = adapter.encoded
    substituted = null
    if (!editor.usable || !text || !ask || encoded.length) { substitutedState = 'ok'; return }
    // A crossed shape (X, ㄨ, メ) is matched to the characters spelled with 㐅 or 乂.
    const candidates = [...new Set([...substituteSequences(text), ...crossedSequences(text)])].slice(0, 8)
    if (!candidates.length) { substitutedState = 'ok'; return }
    substitutedState = 'idle'
    let live = true
    const read = async () => {
      let failed = false
      for (const sequence of candidates) {
        try {
          const chars = await ask(sequence)
          if (live && chars.length) { substituted = { sequence, char: chars[0] }; substitutedState = 'ok'; return }
        } catch { failed = true }
      }
      if (live) substitutedState = failed ? 'error' : 'ok'
    }
    void read()
    return () => { live = false }
  })
  // When a description has no Unicode character, check the Rare Character Compendium for R+XXXX
  // records describing the same sequence. Wait for the local Unicode lookups to succeed first so
  // encoded characters, visual substitutes, and failed local lookups never trigger a remote check.
  let rccMatches = $state(/** @type {import('./lib/rcc.js').RccMatch[]} */ ([]))
  // A description with a crossed shape also lists the records spelled with 㐅 or 乂, after the
  // character, leaving out the records that are that character.
  $effect(() => {
    const text = editor.tree === null ? '' : editor.whole
    const crossed = text ? crossedSequences(text) : []
    if (!editor.usable || !text || [...text].length < 2 || encodedState !== 'ok' || substitutedState !== 'ok' || ((encoded.length || substituted) && !crossed.length)) {
      rccMatches = []
      return
    }
    const example = EXAMPLES.find(example => example.sequence === text)
    const known = example && !example.char && example.rcc ? [{ id: example.rcc }] : []
    rccMatches = known
    const chars = [...new Set([...(substituted ? [substituted.char] : []), ...encoded])]
    const controller = new AbortController(), signal = controller.signal
    let live = true
    Promise.all([
      Promise.all([text, ...crossed].map(sequence => matchRcc(sequence, { signal }))),
      Promise.all(chars.map(char => encodedRcc(char, { signal }))),
    ]).then(([matched, own]) => {
      if (!live) return
      const found = matched.flat()
      const repeated = new Set(own.flat().map(entry => entry.id))
      const byId = new Map([...known, ...found].filter(entry => !repeated.has(entry.id)).map(entry => [entry.id, entry]))
      rccMatches = [...byId.values()].sort((a, b) => a.id - b.id)
    })
    return () => { live = false; controller.abort() }
  })
  // The strokes the output shows: an encoded character's recorded count when the description names
  // one, else the components' counts added up. A single component is its own character. The table
  // is 285 KB gzipped, so it loads once there is a description to count.
  let strokeRecords = $state.raw(/** @type {Map<string, import('../src/svelte/strokes.js').StrokeRecord> | null} */ (null))
  /** @type {Promise<void> | null} */ let strokeRead = null
  $effect(() => {
    if (strokeRecords || strokeRead || editor.tree === null) return
    strokeRead = loadStrokeRecords().then(records => { strokeRecords = records }, () => { strokeRead = null })
  })
  const drawnStrokes = $derived.by(() => {
    const tree = editor.tree, records = strokeRecords
    if (tree === null || !records) return null
    return characterStrokes(tree, char => records.get(char)?.strokes ?? null,
      encoded.map(char => records.get(char)?.strokes ?? null))
  })
  /** @param {string} ch */
  const cp = ch => `U+${/** @type {number} */ (ch.codePointAt(0)).toString(16).toUpperCase().padStart(4, '0')}`
  const points = $derived([...editor.whole].map(ch => ({ ch, cp: cp(ch), vs: selectorInfo(ch)?.tag ?? null })))
  /** Units of the sequence for display in the large preview header, keeping each variation selector with its base. */
  const largeUnits = $derived.by(() => {
    const chars = [...editor.whole]
    /** @type {{ text: string, op: boolean, vs: string | null }[]} */
    const out = []
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i]
      if (!operatorSet.has(ch) && isSelector(chars[i + 1])) {
        const info = selectorInfo(chars[i + 1])
        out.push({ text: ch + chars[i + 1], op: false, vs: info && info.kind !== 'presentation' ? info.tag : null })
        i++
      } else {
        out.push({ text: ch, op: operatorSet.has(ch), vs: null })
      }
    }
    return out
  })
  const ziToolsHref = $derived(editor.whole ? `https://zi.tools/zi/?secondary=ids&seq=${encodeURIComponent(editor.whole)}` : '')
  let sealConverting = $state(false)
  let sealConvertRun = 0
  /** @type {{ sequence: string, leaves: import('../src/adapter/seal-compose.js').SealConvertedLeaf[] } | null} */
  let sealConverted = $state(null)
  const canConvertToSeal = $derived(
    !editor.disabled && !editor.problem && editor.tree !== null && hasNonSealLeaf(editor.tree) && typeof dataAdapter.convertToSeal === 'function',
  )
  const activeSealReconstructed = $derived(
    sealConverted !== null && sealConverted.sequence === editor.whole ? sealConverted : null,
  )
  async function convertToSeal() {
    if (!canConvertToSeal || !dataAdapter.convertToSeal) return
    const source = editor.whole
    const tabId = activeId
    const run = ++sealConvertRun
    sealConverting = true
    try {
      const result = await dataAdapter.convertToSeal(source)
      if (run !== sealConvertRun || activeId !== tabId || editor.whole !== source || !result) return
      const resolvedLeaves = result.leaves.filter(leaf => leaf.tier !== 'unresolved')
      if (!resolvedLeaves.length || result.sequence === source) return
      sealConverted = { sequence: result.sequence, leaves: resolvedLeaves }
      editor.open(result.sequence)
    } catch {
      if (run === sealConvertRun && activeId === tabId) note(t('app.sealConvert.action'))
    } finally {
      if (run === sealConvertRun) sealConverting = false
    }
  }
  /** @param {number} leafIndex @param {string} alt */
  function swapSealLeaf(leafIndex, alt) {
    if (!activeSealReconstructed) return
    const leaf = activeSealReconstructed.leaves[leafIndex]
    if (!leaf) return
    const next = replaceSealLeaf(editor.whole, leafIndex, alt)
    if (!next || next === editor.whole) return
    const leaves = activeSealReconstructed.leaves.map((item, idx) =>
      idx === leafIndex
        ? { ...item, char: alt, alternatives: [item.char, ...item.alternatives.filter(c => c !== alt)] }
        : item,
    )
    sealConverted = { sequence: next, leaves }
    editor.open(next)
  }
  /** @param {string} text */
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); note(t('app.copied', { text })); return true } catch { note(t('app.copyFailed')); return false }
  }
  let footerCopied = $state('')
  let footerTimer = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined)
  /** @param {string} text */
  async function copyFooter(text) {
    const ok = await copy(text)
    footerCopied = ok ? t('app.copied', { text: '' }).trim() : t('app.copyFailed')
    clearTimeout(footerTimer)
    footerTimer = setTimeout(() => { footerCopied = '' }, 2000)
  }
  let copiedLevel = $state('')
  let copiedLevelTimer = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined)
  /** @param {'plain' | 'structure'} kind @param {string} text */
  async function copyLevel(kind, text) {
    const ok = await copy(text)
    if (!ok) return
    copiedLevel = kind
    clearTimeout(copiedLevelTimer)
    copiedLevelTimer = setTimeout(() => { copiedLevel = '' }, 1800)
  }

  // The tabs: choose one, open a new one, open a sequence in one, and close one. One tab always stays
  // open, so the last one closes into a fresh tab. A tab closed by mistake comes back from the note,
  // with its tree and history.
  const current = () => /** @type {import('./lib/tabs.js').Tab} */ (tabs.find(tab => tab.id === activeId))
  /** The document session of the active tab. */
  function currentSession() {
    const tab = current()
    return tab ? sessionFor(tab) : null
  }
  /** Keep a tab's Recent entry on its latest document after a layer change. @param {import('./lib/tabs.js').Tab} tab */
  /** @type {Map<string, ReturnType<typeof setTimeout>>} */
  const recentTimers = new Map()
  function keepRecent(tab = current()) {
    if (!tab || !tab.document || !recents.some(item => item.sequence === tab.sequence)) return
    clearTimeout(recentTimers.get(tab.id))
    recentTimers.set(tab.id, setTimeout(() => {
      recentTimers.delete(tab.id)
      if (!tabs.some(kept => kept.id === tab.id) || !tab.document) return
      recents = remember(tab.sequence, tab.document)
    }, 250))
  }
  /** Keep the active tab's document after the layer dialog changes its session. */
  function layerChanged() {
    const tab = current()
    if (!tab) return
    tab.document = sessionRecord(sessionFor(tab))
    documentTick++
    store()
    syncAddress()
    keepRecent(tab)
  }
  /** The layer panel decomposed a component; make the core tree follow the document. */
  function layerStructureChanged() {
    const tab = current()
    if (!tab) return
    const session = sessionFor(tab)
    editor.open(toSequence(session.document.root))
    tab.document = sessionRecord(session)
    documentTick++
    store()
    keepRecent(tab)
  }
  /** Undo or redo the latest layer transform before falling back to the editor history. */
  /** @param {boolean} undo */
  function layerLabel(undo) {
    const tick = documentTick
    const tab = current()
    if (!tab) return ''
    const session = sessionFor(tab)
    const label = undo ? session.steps.done.at(-1) : session.steps.undone[0]
    return tick >= 0 && (undo ? session.canUndo : session.canRedo) ? label ?? '' : ''
  }
  const undoLayerLabel = $derived(layerLabel(true))
  const redoLayerLabel = $derived(layerLabel(false))
  const canUndoLayer = $derived(Boolean(undoLayerLabel))
  const canRedoLayer = $derived(Boolean(redoLayerLabel))
  const canUndo = $derived(editor.canUndo || canUndoLayer)
  const canRedo = $derived(editor.canRedo || canRedoLayer)
  /** @param {boolean} undo */
  function travelLayer(undo) {
    const tab = current()
    if (!tab) return false
    const session = sessionFor(tab)
    if (!(undo ? session.undo() : session.redo())) return false
    tab.document = sessionRecord(session)
    documentTick++
    store()
    syncAddress()
    keepRecent(tab)
    return true
  }
  function undoAction() { if (!travelLayer(true)) editor.undo() }
  function redoAction() { if (!travelLayer(false)) editor.redo() }
  /** Keep the address on the active tab, including transforms when they carry state. Embedded, the
   *  host page hears of the sequence instead: `{ type: 'ids-input:sequence', sequence, whole }`. */
  function syncAddress() {
    if (embed) {
      if (window.parent !== window) window.parent.postMessage({ type: 'ids-input:sequence', sequence: editor.draft, whole: editor.tree === null ? '' : editor.whole }, '*')
      return
    }
    const tab = current()
    history.replaceState(null, '', linkTo(editor.draft, location, tab ? addressDocument(sessionFor(tab).document) : null))
  }
  // A host page replaces the sequence with `{ type: 'ids-input:open', sequence }`.
  onMount(() => {
    if (!embed) return
    /** @param {MessageEvent} event */
    const heard = event => {
      if (event.source !== window.parent || event.data?.type !== 'ids-input:open' || typeof event.data.sequence !== 'string') return
      editor.reset(event.data.sequence)
    }
    window.addEventListener('message', heard)
    return () => window.removeEventListener('message', heard)
  })
  /** The active tab's document to share, or null when its sequence says it all. */
  function currentDocument() {
    const tab = current()
    return tab ? addressDocument(sessionFor(tab).document) : null
  }
  $effect(() => { void activeId; phonePane = 'input' })
  /** @param {'input' | 'compose' | 'output'} pane */
  function phoneTab(pane) {
    phonePane = pane
    requestAnimationFrame(() => window.scrollTo({ top: 0 }))
  }
  /** Move between the phone tabs with the keyboard. @param {KeyboardEvent} event */
  function phoneKey(event) {
    const at = PHONE_PANES.indexOf(phonePane)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? PHONE_PANES.length - 1
      : event.key === 'ArrowRight' ? at + 1 : event.key === 'ArrowLeft' ? at - 1 : null
    if (next === null || next < 0 || next >= PHONE_PANES.length) return
    event.preventDefault()
    phoneTab(PHONE_PANES[next])
    requestAnimationFrame(() => /** @type {HTMLElement | null} */ (event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[next])?.focus())
  }
  /** A pointer that may become a horizontal tab swipe. @type {{ id: number, x: number, y: number } | null} */
  let swipe = null
  const SWIPE_EXCLUDE = 'button,a,input,select,textarea,[contenteditable="true"],[role="slider"],dialog,.phone-tabs,.handle,.parts-grid,.hits,.results,.tree-box,.tree-list'
  /** @param {PointerEvent} event */
  function swipeStart(event) {
    swipe = null
    if (!event.isPrimary || event.pointerType === 'mouse' || !matchMedia('(max-width: 879px)').matches) return
    if (event.target instanceof Element && event.target.closest(SWIPE_EXCLUDE)) return
    if (adjusting && event.target instanceof Element && event.target.closest('.ids-preview')) return
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }
  /** @param {PointerEvent} event */
  function swipeEnd(event) {
    const start = swipe
    if (!start || start.id !== event.pointerId) return
    swipe = null
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    if (Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.4) return
    const next = PHONE_PANES[PHONE_PANES.indexOf(phonePane) + (dx < 0 ? 1 : -1)]
    if (next) phoneTab(next)
  }
  function swipeCancel() { swipe = null }
  /** The active tab's document title, kept current by the document revision. */
  const currentTitle = $derived.by(() => {
    void documentTick
    const tab = current()
    return tab ? sessionFor(tab).document.title ?? '' : ''
  })
  function openTitle() {
    const tab = current()
    if (!tab) return
    keepTabSession(tab)
    titleOpen = true
  }
  /** @param {string} value */
  function saveTitle(value) {
    const tab = current()
    if (!tab) return
    const session = sessionFor(tab)
    session.setTitle(value)
    tab.document = sessionRecord(session)
    documentTick++
    store()
    syncAddress()
  }
  /** Keep the open tabs and the chosen one for the next visit. */
  function store() { if (!embed) writeTabs(tabs, activeId) }
  /** Keep the active tab's tree and history before another is shown. */
  function flush() {
    const tab = current()
    if (tab) {
      states.set(tab.id, editor.snapshot())
      keepTabSession(tab)
    }
  }
  /** @param {string} id */
  function activate(id) {
    if (id === activeId) return
    const tab = tabs.find(tab => tab.id === id)
    if (!tab) return
    flush()
    activeId = id
    toast = null
    const kept = states.get(id)
    states.delete(id)
    if (kept) editor.restore(kept)
    else editor.reset(tab.sequence)
    store()
    syncAddress()
  }
  /** A new empty tab, or one over `sequence`, shown at once. @param {string} [sequence] */
  function addTab(sequence = '') {
    flush()
    const tab = makeTab(sequence)
    tabs.push(tab)
    activeId = tab.id
    toast = null
    editor.reset(sequence)
    adjusting = false
    if (tab.sequence && !EMPTY_MARKS.includes(tab.sequence)) recents = remember(tab.sequence)
    store()
    return tab
  }
  /** Copy a document beside its source, including its editor history and layer transforms. @param {string} id */
  function duplicateTab(id) {
    const source = tabs.find(tab => tab.id === id)
    if (!source) return
    flush()
    const tab = makeTab(source.sequence, source.saved, source.document ? JSON.parse(JSON.stringify(source.document)) : undefined)
    const state = states.get(id)
    if (state) states.set(tab.id, structuredClone($state.snapshot(state)))
    tabs.splice(tabs.indexOf(source) + 1, 0, tab)
    activate(tab.id)
  }
  /** A sequence opened in the active tab when it is empty, in the tab already showing it, else in a new tab. @param {string} sequence */
  function openSequence(sequence) {
    const text = sequence
    // Embedded, there is one description: what a search hit or a replacement opens takes its place.
    if (embed) {
      toast = null
      editor.reset(text)
      return
    }
    const open = tabs.find(tab => sameSequence(tab.sequence, text))
    if (open) {
      if (!EMPTY_MARKS.includes(text)) recents = remember(text, open.document)
      activate(open.id)
      return
    }
    const tab = current()
    // Only an empty tab is reused: an unreadable draft, or one with history, keeps its tab.
    if (tab && !editor.canUndo && !editor.canRedo && (!tab.sequence || EMPTY_MARKS.includes(tab.sequence))) {
      toast = null
      editor.reset(text)
      adjusting = false
      if (!editor.problem) tab.saved = tab.sequence
      if (!EMPTY_MARKS.includes(text)) recents = remember(text)
      store()
      return
    }
    addTab(text)
  }
  /** Open a recent sequence, with its document when it has one. @param {import('./lib/recent.js').Recent} record */
  function openRecent(record) {
    // A recent document opens its own tab; a tab with another document for the same sequence is
    // not the one this entry stands for.
    const open = tabs.find(tab => sameSequence(tab.sequence, record.sequence)
      && (!record.document || sameShare(tab.document?.document, record.document.document)))
    if (open) {
      recents = remember(record.sequence, open.document)
      activate(open.id)
      return
    }
    if (record.document) {
      flush()
      const tab = makeTab(record.sequence, record.sequence, record.document)
      tabs.push(tab)
      recents = remember(record.sequence, tab.document)
      activate(tab.id)
      return
    }
    openSequence(record.sequence)
  }
  /** Close a tab, showing its neighbour; the note and the reopen history bring it back. @param {string} id */
  function closeTab(id) {
    const at = tabs.findIndex(tab => tab.id === id)
    if (at < 0) return
    closeTabs([id], id === activeId ? tabs[at + 1]?.id ?? tabs[at - 1]?.id : activeId)
  }
  /**
   * Close several tabs at once, showing `show` when it survives, else a fresh tab. The note brings
   * the whole group back.
   * @param {string[]} ids
   * @param {string} [show]
   */
  function closeTabs(ids, show = activeId) {
    const closing = ids
      .map(id => ({ id, at: tabs.findIndex(tab => tab.id === id) }))
      .filter(entry => entry.at >= 0)
      .sort((a, b) => a.at - b.at)
    if (!closing.length) return
    // Keep the active tab's tree in its tab before its snapshot is taken.
    flush()
    const removed = closing.map(({ id, at }) => ({
      tab: /** @type {import('./lib/tabs.js').Tab} */ (tabs[at]),
      at,
      state: states.get(id),
    }))
    // A close note's empty tab belongs to the history once it is closed in turn: the older group
    // that left it must not take it back as its own leftover when that group is restored.
    const closingIds = new Set(removed.map(entry => entry.tab.id))
    if (closedGroups.some(group => group.fresh && closingIds.has(group.fresh))) {
      closedGroups = closedGroups.map(group => group.fresh && closingIds.has(group.fresh) ? { ...group, fresh: undefined } : group)
    }
    const before = activeId
    const wasActive = removed.some(entry => entry.tab.id === before)
    // Remove from the end so each recorded index still names its tab.
    for (const entry of [...removed].reverse()) {
      tabs.splice(entry.at, 1)
      states.delete(entry.tab.id)
      sessions.delete(entry.tab.id)
    }
    const kept = tabs.find(tab => tab.id === show)
    /** @type {import('./lib/tabs.js').Tab | undefined} */
    let fresh
    if (!kept) {
      // One tab always stays open: closing every tab leaves a new empty one in their place.
      fresh = makeTab()
      tabs.push(fresh)
      activeId = fresh.id
      editor.reset('')
      adjusting = false
    } else if (wasActive) {
      activeId = kept.id
      const saved = states.get(kept.id)
      states.delete(kept.id)
      if (saved) editor.restore(saved)
      else editor.reset(kept.sequence)
    }
    /** @type {ClosedGroup} */
    const group = { tabs: removed, active: wasActive ? before : null, ...(fresh ? { fresh: fresh.id } : {}) }
    closedGroups = [...closedGroups, group].slice(-10)
    const name = removed.length === 1 ? removed[0].tab.sequence || t('app.tabs.untitled') : ''
    toast = { id: ++notes, text: removed.length === 1 ? t('app.tabs.closed', { name }) : t('app.tabs.closedMany', { count: removed.length }),
      action: t('ids.undo.label'), duration: removed.length > 1 ? 10000 : 6000, close: true,
      run: () => restoreClosed(group) }
    store()
  }
  /**
   * Put a closed group back where it was, taking back the empty tab that replaced it.
   * @param {{ tab: import('./lib/tabs.js').Tab, at: number, state?: ReturnType<typeof editor.snapshot> }[]} removed
   * @param {string | null} wasActive
   * @param {string} [replacement]
   * @param {boolean} [first] show the first restored tab when the tab that was active is not back
   */
  function reopenTabs(removed, wasActive, replacement, first = false) {
    const fresh = tabs.find(tab => tab.id === replacement)
    // The replacement is a placeholder: take it back while it is empty and untouched, even if
    // another tab has been opened since the close.
    if (fresh && !fresh.sequence && (fresh.id !== activeId || (!editor.canUndo && !editor.canRedo))) {
      tabs.splice(tabs.indexOf(fresh), 1)
      states.delete(fresh.id)
      sessions.delete(fresh.id)
    }
    for (const { tab, at, state } of removed) {
      if (tabs.some(kept => kept.id === tab.id)) continue
      tabs.splice(Math.min(at, tabs.length), 0, tab)
      if (state) states.set(tab.id, state)
    }
    const target = wasActive && tabs.some(tab => tab.id === wasActive) ? wasActive
      : first ? removed[0]?.tab.id
      : null
    if (target && target !== activeId) activate(target)
    else store()
  }
  /** Put a closed group back and take it off the reopen history. @param {ClosedGroup} group @param {boolean} [first] */
  function restoreClosed(group, first = false) {
    closedGroups = closedGroups.filter(entry => entry !== group)
    if (toast?.close) toast = null
    reopenTabs(group.tabs, group.active, group.fresh, first)
  }
  /** Reopen the tab or group closed last, showing it. */
  function reopenClosed() {
    const group = closedGroups.at(-1)
    if (group) restoreClosed(group, true)
  }
  /** Bring one tab from a closed group back, showing it; the group's other tabs stay listed.
   *  @param {ClosedGroup} group
   *  @param {ClosedGroup['tabs'][number]} entry */
  function reopenRecentTab(group, entry) {
    const at = group.tabs.indexOf(entry)
    if (at < 0) return
    flush()
    // The empty tab a close left behind goes when the group's first tab comes back.
    const fresh = tabs.find(tab => tab.id === group.fresh)
    if (fresh && !fresh.sequence && (fresh.id !== activeId || (!editor.canUndo && !editor.canRedo))) {
      tabs.splice(tabs.indexOf(fresh), 1)
      states.delete(fresh.id)
      sessions.delete(fresh.id)
    }
    // Place the tab beside the group's tabs already back, so any order ends in the old order.
    const open = new Set(tabs.map(tab => tab.id))
    let index = -1
    for (let i = at - 1; i >= 0 && index < 0; i--) {
      const id = group.tabs[i].tab.id
      if (open.has(id)) index = tabs.findIndex(tab => tab.id === id) + 1
    }
    for (let i = at + 1; i < group.tabs.length && index < 0; i++) {
      const id = group.tabs[i].tab.id
      if (open.has(id)) index = tabs.findIndex(tab => tab.id === id)
    }
    if (index < 0) index = Math.min(entry.at, tabs.length)
    tabs.splice(index, 0, entry.tab)
    if (entry.state) states.set(entry.tab.id, entry.state)
    // Take the tab off the history; the group keeps its other tabs for their own rows.
    const rest = group.tabs.filter(item => item !== entry)
    const remaining = { ...group, tabs: rest, active: group.active === entry.tab.id ? null : group.active, fresh: undefined }
    closedGroups = rest.length ? closedGroups.map(item => item === group ? remaining : item) : closedGroups.filter(item => item !== group)
    activate(entry.tab.id)
    tick().then(() => tabStrip?.focusTab())
  }
  /** Close every tab but `id`, showing it. @param {string} id */
  function closeOthers(id) {
    closeTabs(tabs.filter(tab => tab.id !== id).map(tab => tab.id), id)
  }
  /** Close the tabs before `id`, showing it when the active tab goes. @param {string} id */
  function closeLeft(id) {
    const at = tabs.findIndex(tab => tab.id === id)
    if (at > 0) closeTabs(tabs.slice(0, at).map(tab => tab.id), id)
  }
  /** Close the tabs after `id`, showing it when the active tab goes. @param {string} id */
  function closeRight(id) {
    const at = tabs.findIndex(tab => tab.id === id)
    if (at >= 0) closeTabs(tabs.slice(at + 1).map(tab => tab.id), id)
  }
  /** Ask before closing every tab. */
  function askCloseAll() { closeAllOpen = true }
  function closeAllTabs() {
    closeAllOpen = false
    closeTabs(tabs.map(tab => tab.id))
    tick().then(() => /** @type {HTMLElement | null} */ (document.querySelector('.tabbar .tab.on [role="tab"]'))?.focus())
  }
  /** Show the tab `step` places on, round the strip. @param {number} step */
  function cycle(step) {
    const at = tabs.findIndex(tab => tab.id === activeId)
    if (tabs.length < 2 || at < 0) return
    activate(tabs[(at + step + tabs.length) % tabs.length].id)
  }
  /** Put the tab at `from` where `to` was, keeping the active tab and its editor. @param {number} from @param {number} to */
  function moveTab(from, to) {
    if (from === to || from < 0 || to < 0 || from >= tabs.length || to >= tabs.length) return
    const [tab] = tabs.splice(from, 1)
    tabs.splice(to, 0, tab)
  }

  /** Save the active tab's document as .ids.json. */
  function saveDocument() {
    const tab = current()
    if (!tab) return
    keepTabSession(tab)
    const file = documentFile(sessionFor(tab).document, editor.whole)
    download(file, file.name)
    note(t('app.file.saved', { name: file.name }))
  }

  /** Open a document file as a new tab. @param {File} file */
  async function openFile(file) {
    try {
      const document = await readDocumentFile(file)
      const session = createDocumentSession(document)
      const tab = makeTab(toSequence(document.root), toSequence(document.root), sessionRecord(session))
      tabs.push(tab)
      recents = remember(tab.sequence, tab.document)
      activate(tab.id)
    } catch {
      note(t('app.file.openFailed', { name: file.name }))
    }
  }
  /** Open several document files as tabs, in order. @param {Iterable<File>} files */
  async function openFiles(files) {
    for (const file of files) await openFile(file)
  }
  /** Open chosen .ids.json, SVG or PNG files as tabs. @param {Event} event */
  async function openDocument(event) {
    const input = /** @type {HTMLInputElement} */ (event.currentTarget)
    const files = [...(input.files ?? [])]
    input.value = ''
    await openFiles(files)
  }
  let dropping = $state(false)
  /** @param {DragEvent} event */
  function dropDocument(event) {
    if (embed) return
    const files = event.dataTransfer?.files
    dropping = false
    if (!files?.length) return
    event.preventDefault()
    void openFiles(files)
  }
  /** @param {DragEvent} event */
  function dragFiles(event) {
    if (embed || !event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    dropping = true
  }
  /** @param {DragEvent} event */
  function leaveFiles(event) {
    if (!event.relatedTarget) dropping = false
  }

  const recentItems = $derived(recents.map(record => ({ label: record.sequence, lang: 'ja', hint: record.sequence, run: () => openRecent(record) })))
  const fileItems = $derived([
    { label: t('app.file.new'), icon: 'plus', run: () => addTab() },
    { label: t('app.file.openDocument'), icon: 'download', run: () => documentInput?.click() },
    { label: t('app.file.saveDocument'), icon: 'save', disabled: editor.tree === null, run: saveDocument },
    { label: t('app.file.title'), disabled: editor.tree === null, run: openTitle },
    { separator: /** @type {const} */ (true) },
    { label: t('app.file.recent'), icon: 'history', disabled: !recentItems.length, submenu: recentItems },
    { separator: /** @type {const} */ (true) },
    { label: t('app.tabs.reopen'), icon: 'history', disabled: !closedGroups.length, run: reopenClosed },
    { label: t('app.tabs.duplicate'), icon: 'copy', run: () => duplicateTab(activeId) },
    { separator: /** @type {const} */ (true) },
    { label: t('app.share.label'), icon: 'share', disabled: editor.tree === null, run: () => { const tab = current(); if (tab) keepTabSession(tab); shareOpen = true } },
    { label: t('app.file.exportAs'), icon: 'download', disabled: !canExport, submenu: /** @type {const} */ (['svg', 'png']).map(format => ({ label: format.toUpperCase(), disabled: !canExport, run: () => { exportPanel?.save(format) } })) },
    { separator: /** @type {const} */ (true) },
    { label: t('app.report.title'), icon: 'mail', run: () => reportOpen = true },
    { label: 'Feedback', icon: 'mail', run: () => window.GlyphAtlasFeedback?.open({ subject: editor.whole ? `IDS: ${editor.whole}` : undefined }) },
  ])

  const selectedText = $derived(editor.chosen ? editor.sequenceAt(editor.chosen) : editor.whole)
  const canCopy = $derived(editor.chosen ? editor.picked != null : editor.tree !== null)
  /** Clipboard writes must succeed before a cut changes the tree. @param {boolean} [cut] */
  async function copySelection(cut = false) {
    const tree = editor.tree, path = editor.chosen ?? [], text = selectedText
    if (!canCopy) return
    try {
      await navigator.clipboard.writeText(text)
      if (cut && editor.tree === tree) editor.empty(path)
      else note(t('app.copied', { text }))
    } catch { note(t('app.copyFailed')) }
  }
  async function pasteSelection() {
    const tree = editor.tree, path = editor.chosen
    try {
      const text = unalias((await navigator.clipboard.readText()).trim())
      if (editor.tree !== tree) return
      if (!text || parse(text, { open: true }).problem) { note(t('app.edit.invalidPaste')); return }
      if (path) editor.take(text, path)
      else editor.open(text)
    } catch { note(t('app.edit.pasteFailed')) }
  }
  function selectAll() { if (editor.tree !== null) { editor.choose([], { toggle: false }); editor.focusChosen(work) } }
  /** @param {{ sequence: string, char: string, rcc?: number, refs?: number[], abbreviates?: string, modern?: string, standard?: string, traditional?: string, reading?: string }} example @param {string} lang @param {number[]} [groupRefs] @param {string} [readingLang] @param {string} [groupKey] */
  function exampleItem(example, lang, groupRefs = [], readingLang = 'ja', groupKey = '') {
    const point = example.char ? cp(example.char) : ''
    const rccCodeText = !example.char && example.rcc ? rccCode(example.rcc) : ''
    const noteLink = rccCodeText && example.rcc
      ? { label: rccCodeText, href: rccUrl(example.rcc, locale), title: t('app.rcc.open', { code: rccCodeText }) }
      : undefined
    const standard = example.standard ?? example.char
    const traditional = example.traditional ?? standard
    const target = example.char || example.abbreviates || ''
    const citation = (example.refs ?? groupRefs).map(/** @param {number} n */ n => `[${n}]`).join('')
    // A 二簡字 form names the standard it replaces. Where the form itself is unencoded, its note
    // names that standard without marking a Unicode code point; where it is encoded, the note names the form.
    const replaces = groupKey === 'erjian' && standard ? `${standard}${traditional === standard ? '' : ` ${traditional}`}` : ''
    const encodedForm = groupKey === 'erjian' && example.char ? `${point}${replaces ? ` · ${replaces}` : ''}` : ''
    const noteText = example.abbreviates ? `${example.abbreviates} · ${t('app.examples.abbreviation')}`
      : noteLink ? (replaces ? `· ${replaces}` : '')
      : groupKey === 'erjian' && standard ? (encodedForm || replaces)
      : example.char ? [example.modern, point].filter(Boolean).join(' · ')
      : t('app.examples.none')
    return {
      leading: groupKey === 'erjian' && example.char ? undefined : target || undefined,
      label: example.sequence,
      sequence: example.sequence,
      note: [noteText, citation].filter(Boolean).join(' '),
      noteLink,
      reading: example.reading,
      readingLang,
      unencoded: !example.char,
      lang,
      drawing: (face === 'sans' ? undefined : faceArt.get(face)?.get(example.sequence)) ?? prepared.get(example.sequence),
      hint: [groupKey === 'erjian' && example.char ? `${example.sequence}　${point}${replaces ? `　${replaces}` : ''}` : replaces ? `${example.sequence}　${rccCodeText ? `${rccCodeText}　` : ''}${replaces}${rccCodeText ? '' : `　${t('app.examples.none')}`}` : example.abbreviates ? `${example.abbreviates}　${example.sequence}　${t('app.examples.abbreviation')}` : example.char ? `${example.char}${example.sequence === example.char ? '' : `　${example.sequence}`}　${point}` : `${example.sequence}　${rccCodeText || t('app.examples.none')}`, citation].filter(Boolean).join('　'),
      run: () => addTab(example.sequence),
    }
  }
  const exampleItems = $derived(EXAMPLE_GROUPS.flatMap(group => [
    { heading: t(`app.examples.${group.key}`) },
    ...group.examples.map(example => exampleItem(example, hasTangut(example.sequence) ? 'txg' : isShuishu(example.sequence) ? 'swi' : isJurchen(example.sequence) ? 'juc' : 'ja', group.refs, ['korean', 'hangul', 'gugyeol'].includes(group.key) ? 'ko' : group.key === 'nom' ? 'vi' : group.key === 'jurchen' ? 'juc' : 'ja', group.key)),
  ]))
  const exampleView = $derived({
    list: t('app.examples.list'), cards: t('app.examples.cards'), cardsSelected: exampleCards,
    onchange: (/** @type {boolean} */ cards) => exampleCards = cards,
    filter: {
      label: t('app.examples.filter'), all: t('app.examples.filterAll'), encoded: t('app.examples.encoded'),
      unencoded: t('app.examples.unencoded'), empty: t('app.examples.noMatch'),
    },
  })
  // A blank tab comes from the strip's +; the chevron beside it opens the full template catalogue
  // and the examples, each starting a new tab with the focus in its sequence field.
  const focusNewTab = () => tick().then(() => /** @type {HTMLInputElement | null} */ (work?.querySelector('.ids-field input'))?.focus())
  const starter = $derived({
    editor, items: exampleItems, view: exampleView,
    onstart: sequence => { addTab(sequence); focusNewTab() },
    onstarted: focusNewTab,
    // Closed tabs, newest group first and in tab order within it; choosing a row brings that tab back.
    recent: [...closedGroups].reverse().flatMap(group => group.tabs.map(entry => ({
      key: entry.tab.id,
      name: tabName(entry.tab) || t('app.tabs.untitled'),
      sequence: entry.tab.whole || entry.tab.sequence,
      reopen: () => reopenRecentTab(group, entry),
    }))),
  })
  // The history, oldest first; a step undone is the next to redo.
  const historyItems = $derived.by(() => {
    const { done, undone } = editor.steps
    if (!done.length && !undone.length) return [{ label: t('app.history.empty'), disabled: true }]
    return [
      ...done.map((label, i) => ({ label, checked: i === done.length - 1 ? true : undefined, run: () => editor.travel(i + 1 - done.length) })),
      ...(undone.length ? [{ heading: t('app.history.undone') }] : []),
      ...undone.map((label, i) => ({ label, run: () => editor.travel(i + 1) })),
    ]
  })

  let replacementOpen = $state(false), aboutOpen = $state(false), sponsorOpen = $state(false), prefsOpen = $state(false), shareOpen = $state(false), moreOpen = $state(false), pointsOpen = $state(false), layerOpen = $state(false), closeAllOpen = $state(false)
  // A problem report: the menus open it, and `?report=1` opens it on arrival.
  let reportOpen = $state(!embed && params.get('report') === '1')
  const endpoint = reportEndpoint(location)
  // The deep link opens the dialog once: the address drops it, so a reload lands in the workshop.
  if (reportOpen) {
    const arrived = new URL(location.href)
    arrived.searchParams.delete('report')
    history.replaceState(null, '', arrived.href)
  }
  /** The whole workspace as the report carries it: every tab with its drawing adjustments, the tab
   *  shown, and the settings the page is being seen with. */
  function reportWorkspace() {
    const tab = current()
    if (tab) keepTabSession(tab)
    return {
      tabs: tabs.map(item => ({ id: item.id, sequence: item.sequence, document: item.document ? JSON.parse(JSON.stringify(item.document)) : undefined })),
      activeTab: activeId,
      view, face, theme, locale,
      widths: { input: columns.input, output: columns.output, split },
    }
  }
  async function focusActiveEditor() {
    await tick()
    if (!work) return
    if (view === 'tree') {
      const row = /** @type {HTMLElement | null} */ (work.querySelector('.ids-treelist [aria-selected="true"]') ?? work.querySelector('.ids-treelist [tabindex="0"]'))
      row?.focus()
    } else await editor.focusChosen(work)
  }
  /** @param {KeyboardEvent} event */
  function keys(event) {
    if (event.defaultPrevented || event.isComposing) return
    const target = /** @type {HTMLElement} */ (event.target)
    if (target.closest('dialog, [role="dialog"]')) return
    const command = (event.ctrlKey || event.metaKey) && !event.altKey
    const mod = command && !event.shiftKey
    if (mod && event.key === ',' && !embed) { event.preventDefault(); prefsOpen = true; return }
    // The browser may keep Ctrl+Shift+T for its own closed tabs; where it does not, this reopens one.
    if (command && event.shiftKey && event.key.toLowerCase() === 't' && closedGroups.length
      && !target.closest('[role="menu"], [role="menubar"]')) {
      event.preventDefault()
      const inStrip = Boolean(target.closest('.tabbar'))
      reopenClosed()
      if (inStrip) tick().then(() => /** @type {HTMLElement | null} */ (document.querySelector('.tabbar .tab.on [role="tab"]'))?.focus())
      return
    }
    // The browser may keep Ctrl+Tab for itself; where it does not, it moves between the tabs.
    if (command && tabs.length > 1 && (event.key === 'Tab' || event.key === 'PageDown' || event.key === 'PageUp')) {
      event.preventDefault()
      const inStrip = Boolean(target.closest('.tabbar'))
      const inEditor = target instanceof Node && Boolean(work?.contains(target))
      cycle(event.key === 'Tab' ? (event.shiftKey ? -1 : 1) : (event.key === 'PageDown' ? 1 : -1))
      if (inStrip) tick().then(() => /** @type {HTMLElement | null} */ (document.querySelector('.tabbar .tab.on [role="tab"]'))?.focus())
      else if (inEditor) focusActiveEditor()
      return
    }
    if (target.closest('input, textarea, select, [contenteditable="true"], [role="menu"]')) return
    if (mod && ['c', 'x', 'v', 'a'].includes(event.key.toLowerCase())) {
      if (['c', 'x'].includes(event.key.toLowerCase()) && !getSelection()?.isCollapsed) return
      event.preventDefault()
      if (event.key.toLowerCase() === 'a') selectAll()
      else if (event.key.toLowerCase() === 'v') pasteSelection()
      else copySelection(event.key.toLowerCase() === 'x')
      return
    }
    const key = event.key.toLowerCase()
    if (mod && key === 'z' && (event.shiftKey ? canRedoLayer : canUndoLayer)) {
      event.preventDefault()
      if (event.shiftKey) travelLayer(false); else travelLayer(true)
      return
    }
    if (mod && key === 'y' && canRedoLayer) { event.preventDefault(); travelLayer(false); return }
    editor.keydown(event, { root: work, slot })
  }
  const undoTitle = $derived(canUndoLayer ? t('ids.undo.named', { step: undoLayerLabel }) : editor.steps.done.at(-1) ? t('ids.undo.named', { step: editor.steps.done.at(-1) ?? '' }) : t('ids.undo.label'))
  const redoTitle = $derived(canRedoLayer ? t('ids.redo.named', { step: redoLayerLabel }) : editor.steps.undone[0] ? t('ids.redo.named', { step: editor.steps.undone[0] }) : t('ids.redo.label'))
  const editItems = $derived([
    { label: undoTitle, icon: 'undo', shortcut: shortcut('mod+z'), disabled: !canUndo, run: undoAction },
    { label: redoTitle, icon: 'redo', shortcut: shortcut('mod+shift+z'), disabled: !canRedo, run: redoAction },
    { separator: /** @type {const} */ (true) },
    { label: t('app.edit.cut'), icon: 'cut', shortcut: shortcut('mod+x'), disabled: !canCopy, run: () => { copySelection(true) } },
    { label: t('app.copy'), icon: 'copy', shortcut: shortcut('mod+c'), disabled: !canCopy, run: () => { copySelection() } },
    { label: t('app.edit.paste'), icon: 'paste', shortcut: shortcut('mod+v'), run: () => { pasteSelection() } },
    { separator: /** @type {const} */ (true) },
    { label: t('app.edit.selectAll'), shortcut: shortcut('mod+a'), disabled: editor.tree === null, run: selectAll },
    { label: t('ids.clear'), icon: 'trash', disabled: editor.picked == null, run: () => editor.empty(editor.chosen) },
    { separator: /** @type {const} */ (true) },
    { label: t('app.prefs.title'), icon: 'settings', shortcut: shortcut('mod+,'), run: () => prefsOpen = true },
  ])
  let imageReaderOpen = $state(false)
  /** @type {{ loadFile: (file: File) => Promise<void> } | null} */
  let imageReader = $state(null)
  /** Open the inline glyph image reader inside From and load a dropped or pasted image. @param {File} file */
  function readFromImage(file) {
    dropping = false
    imageReaderOpen = true
    tick().then(() => { void imageReader?.loadFile(file) })
  }

  /** @param {import('./lib/theme.js').Theme} next */
  const setTheme = next => { theme = next; applyTheme(next) }
</script>

{#snippet weightControl(id)}
  <div class="weight-bar" ondblclick={event => event.stopPropagation()}>
    <label class="weight-label" for={id}>{t('fontMixer.weight')}</label>
    <input {id} class="ui-range weight-range" type="range" min={WEIGHT_MIN} max={WEIGHT_MAX} step="1"
      bind:value={weight} style:--fill={weightFill} aria-valuetext={`${weight}%`}
      onchange={keepWeight} ondblclick={resetWeight} />
    <output class="weight-value" for={id} ondblclick={resetWeight}>{weight}%</output>
    <button type="button" class="weight-reset" disabled={weight === WEIGHT_DEFAULT} aria-hidden={weight === WEIGHT_DEFAULT}
      tabindex={weight === WEIGHT_DEFAULT ? -1 : undefined} title={t('ids.adjust.reset')} aria-label={t('ids.adjust.reset')} onclick={resetWeight}>
      <Icon name="close" size={12} />
    </button>
  </div>
{/snippet}

{#snippet fontSwitch(wait)}
  <FontSwitch faces={FONT_FACES} {face} onchange={key => face = key} label={t('app.font.label')} {t}>
    {#snippet sample(option)}
      <FaceSample sequence={editor.whole} draw={sampleDraw(option)} delay={wait}>
        {#snippet fallback()}<span class="specimen">Aa</span>{/snippet}
      </FaceSample>
    {/snippet}
    {#snippet children()}
      <button type="button" class="font-choice" aria-pressed={mixed} aria-label={t('app.font.mix')} title={t('app.font.mix')} onclick={() => {
        const nextMixed = !mixed
        if (nextMixed) {
          const nextMix = storedMix()
          mix = nextMix
          weight = clampWeight(nextMix.weight * 100)
        } else {
          weight = clampWeight(load('font-weight', WEIGHT_DEFAULT))
        }
        mixed = nextMixed
      }}>
        <Icon name="blend" size={16} />
        <span class="wide">{t('app.font.mix')}</span>
      </button>
      {#if mixed}
        <a class="font-choice" href={`./font-mixer.html?lang=${locale}${editor.tree === null ? '' : `&ids=${encodeURIComponent(editor.whole)}`}`} aria-label={t('app.font.mixSet')} title={t('app.font.mixSet')}>
          <Icon name="settings" size={16} />
        </a>
      {/if}
    {/snippet}
  </FontSwitch>
{/snippet}

<svelte:window onkeydown={keys} ondragenter={dragFiles} ondragover={dragFiles} ondragleave={leaveFiles} ondrop={dropDocument}
  onpointerdown={swipeStart} onpointerup={swipeEnd} onpointercancel={swipeCancel} />
<svelte:head><title>{currentTitle ? `${currentTitle} — ${t('app.title')}` : `${t('app.title')} — ${t('ids.label')}`}</title></svelte:head>

<div class="app" lang={locale} data-composer={base}
  style:--chrome-height="{chromeHeight}px" style:--phone-tabs-height="{tabsHeight}px">
  <div class="chrome" bind:offsetHeight={chromeHeight}>
    <header class="bar">
      {#if !embed}
      <SiteSelect title={t('app.title')} label={t('app.sitesLabel')} more={t('app.sitesMore')} {locale} href="/" compact />
      <span class="wide-only"><MenuBar label={t('app.menu')} menus={[{ label: t('app.file.label'), items: fileItems }, { label: t('app.edit.label'), items: editItems }]} {keyHints} /></span>
      {/if}
      <nav class="tools" aria-label={t('app.toolbar')}>
        <div class="group">
          <button type="button" class="ui-button key-hint" disabled={!canUndo} title={undoTitle} aria-label={undoTitle} aria-keyshortcuts="Control+Z Meta+Z" onclick={undoAction}>
            <Icon name="undo" />{#if keyHints}<KeyHint combos={['mod+z']} />{/if}</button>
          <button type="button" class="ui-button key-hint" disabled={!canRedo} title={redoTitle} aria-label={redoTitle} aria-keyshortcuts="Control+Shift+Z Control+Y Meta+Shift+Z Meta+Y" onclick={redoAction}>
            <Icon name="redo" />{#if keyHints}<KeyHint combos={['mod+shift+z', 'mod+y']} />{/if}</button>
          {#if !embed}<span class="wide-only"><Menu label={t('app.history.label')} icon="history" text={false} items={historyItems} {keyHints} /></span>{/if}
        </div>
        {#if !embed}<span class="wide-only"><Menu label={t('app.examples.label')} icon="book" items={exampleItems} {keyHints} wide view={exampleView} /></span>{/if}
      {@render fontSwitch(400)}
      </nav>
      {#if !embed}
      <button type="button" class="sponsor" title={t('app.sponsor.label')} aria-label={t('app.sponsor.label')} aria-haspopup="dialog" aria-expanded={sponsorOpen} onclick={() => sponsorOpen = true}>
        <span class="sponsor-face" aria-hidden="true">
          <img src="/sponsor-face.webp" alt="" width="24" height="24" decoding="async" />
          <svg class="sponsor-heart" viewBox="0 0 24 24">
            <path d="M12 21s-8.5-5.1-8.5-11.3A4.7 4.7 0 0 1 12 6.9a4.7 4.7 0 0 1 8.5 2.8C20.5 15.9 12 21 12 21Z" />
          </svg>
        </span>
        <span class="sponsor-label">{t('app.sponsor.label')}</span>
      </button>
      <div class="end">
        <button type="button" class="ui-button" disabled={editor.tree === null} title={t('app.share.label')} aria-label={t('app.share.label')} onclick={() => { const tab = current(); if (tab) keepTabSession(tab); shareOpen = true }}><Icon name="share" /><span class="wide">{t('app.share.label')}</span></button>
        <Menu label={localeName} ariaLabel={`${t('app.language')}: ${localeName}`} icon="globe" items={localeItems} align="end" {keyHints} compact />
        <button type="button" class="ui-button key-hint" bind:this={settingsButton} aria-haspopup="dialog" aria-expanded={prefsOpen} title={t('app.prefs.title')} aria-label={t('app.prefs.title')} aria-keyshortcuts="Control+, Meta+," onclick={() => prefsOpen = !prefsOpen}><Icon name="settings" />{#if keyHints}<KeyHint combos={['mod+,']} />{/if}</button>
        <button type="button" class="ui-button" title={t('app.about.title')} aria-label={t('app.about.title')} onclick={() => aboutOpen = true}><Icon name="info" /></button>
      </div>
      <button type="button" class="ui-button more phone-only" title={t('app.menu')} aria-label={t('app.menu')} aria-haspopup="dialog" aria-expanded={moreOpen} onclick={() => moreOpen = true}><Icon name="menu" /></button>
      {/if}
    </header>
    {#if !embed}
    <div class="tabs-slot">
      <TabStrip bind:this={tabStrip} {tabs} {activeId} panelId={uid} {t} draw={icons} onselect={activate} onclose={closeTab} onnew={() => addTab()} onduplicate={duplicateTab}
        oncloseothers={closeOthers} oncloseleft={closeLeft} oncloseright={closeRight} oncloseall={askCloseAll}
        onreopen={reopenClosed} canreopen={closedGroups.length > 0} onmove={moveTab} oncommit={store} {starter} />
    </div>
    {/if}
  </div>

  <main class="workspace" bind:this={work}>
    <div class="work" id={uid} role="tabpanel" aria-labelledby={`${uid}-tab-${activeTab.id}`}
      bind:clientWidth={workWidth} style:--input-width="{columns.input}px" style:--output-width="{columns.output}px">
      <div class="phone-tabs" role="tablist" aria-label={t('app.phone.panels')} bind:offsetHeight={tabsHeight}>
        <button type="button" role="tab" id="phone-input-tab" aria-controls="input-panel" aria-selected={phonePane === 'input'} tabindex={phonePane === 'input' ? 0 : -1} onclick={() => phoneTab('input')} onkeydown={phoneKey}><Icon name="pencil" size={16} /><span>{t('app.input')}</span></button>
        <button type="button" role="tab" id="phone-compose-tab" aria-controls="compose-panel" aria-selected={phonePane === 'compose'} tabindex={phonePane === 'compose' ? 0 : -1} onclick={() => phoneTab('compose')} onkeydown={phoneKey}><Icon name="layers" size={16} /><span>{t('app.phone.compose')}</span></button>
        <button type="button" role="tab" id="phone-output-tab" aria-controls="output-panel" aria-selected={phonePane === 'output'} tabindex={phonePane === 'output' ? 0 : -1} onclick={() => phoneTab('output')} onkeydown={phoneKey}><Icon name="eye" size={16} /><span>{t('app.output')}</span></button>
      </div>
      <section class="pane input" class:phone-active={phonePane === 'input'} id="input-panel" aria-label={t('app.input')}>
        <div class="block">
          <div class="label-row">
            <h2 class="label">{t('ids.label')}</h2>
            {#if points.length}
              <div class="label-actions">
                {#if canConvertToSeal}
                  <button type="button" class="points-btn seal-convert-btn" disabled={sealConverting} title={t('app.sealConvert.action')} onclick={convertToSeal}>{t('app.sealConvert.action')}</button>
                {/if}
                <button type="button" class="points-btn" aria-haspopup="dialog" title={t('app.codePoints', { count: points.length })} onclick={() => pointsOpen = true}>{t('app.codePoints', { count: points.length })}</button>
                {#if ziToolsHref}
                  <a class="points-link" href={ziToolsHref} target="_blank" rel="noopener noreferrer" aria-label={t('info.site.zitools')} title={t('info.site.zitools')}><Icon name="link" size={15} /></a>
                {/if}
              </div>
            {/if}
          </div>
          <div class="seq-line">
            <IdsSequence {editor} label={false} variations variationsHref={entry => `./ucv.html?lang=${locale}#ucv-${entry}`} />
            <button type="button" class="ui-button seq-copy" disabled={!editor.whole} title={t('app.copySequence')} aria-label={t('app.copySequence')} onclick={() => copy(editor.whole)}><Icon name="copy" /></button>
          </div>
          {#if activeSealReconstructed}
            <div class="seal-reconstructed" role="status">
              <span class="seal-badge">{t('app.sealConvert.badge')}</span>
              {#each activeSealReconstructed.leaves as leaf, leafIndex (leafIndex)}
                {#if leaf.alternatives.length}
                  <span class="seal-swaps">
                    {#each leaf.alternatives as alt (alt)}
                      <button type="button" class="seal-swap-chip" title={t('app.sealConvert.swap', { char: alt })} aria-label={t('app.sealConvert.swap', { char: alt })} onclick={() => swapSealLeaf(leafIndex, alt)}>
                        <FaceSample sequence={alt} draw={icons} delay={0}>
                          {#snippet fallback()}<span>{alt}</span>{/snippet}
                        </FaceSample>
                      </button>
                    {/each}
                  </span>
                {/if}
              {/each}
            </div>
          {/if}
          <IdsDidYouMean {editor} />
          {#if editor.usable}
            {@const levels = idsLevels(editor.whole)}
            {#if levels.plain !== levels.detailed || levels.structure !== levels.detailed}
              <div class="ids-levels">
                {#if levels.plain !== levels.detailed}
                  <div class="ids-level-pill">
                    <span class="ids-level-name">{t('app.levels.plain')}</span>
                    <span class="ids-level-seq">{levels.plain}</span>
                    <button type="button" class="ids-level-copy" class:copied={copiedLevel === 'plain'} title={`${t('app.copy')}: ${levels.plain}`} aria-label={`${t('app.copy')} ${t('app.levels.plain')}: ${levels.plain}`} onclick={() => copyLevel('plain', levels.plain)}>
                      <Icon name={copiedLevel === 'plain' ? 'check' : 'copy'} size={13} />
                      <span>{copiedLevel === 'plain' ? t('app.copied', { text: '' }).trim() : t('app.copy')}</span>
                    </button>
                  </div>
                {/if}
                {#if levels.structure !== levels.detailed && levels.structure !== levels.plain}
                  <div class="ids-level-pill">
                    <span class="ids-level-name">{t('app.levels.structure')}</span>
                    <span class="ids-level-seq">{levels.structure}</span>
                    <button type="button" class="ids-level-copy" class:copied={copiedLevel === 'structure'} title={`${t('app.copy')}: ${levels.structure}`} aria-label={`${t('app.copy')} ${t('app.levels.structure')}: ${levels.structure}`} onclick={() => copyLevel('structure', levels.structure)}>
                      <Icon name={copiedLevel === 'structure' ? 'check' : 'copy'} size={13} />
                      <span>{copiedLevel === 'structure' ? t('app.copied', { text: '' }).trim() : t('app.copy')}</span>
                    </button>
                  </div>
                {/if}
              </div>
            {/if}
          {/if}
          <button type="button" class="replacement-link" onclick={() => replacementOpen = true}>{t('app.replacement.title')}</button>
          {#if editor.problem}<p class="status fault" role="status">{editor.problem}</p>
          {:else if editor.pending}<p class="status" role="status">{wholeComponentLookup ? t('ids.search.emptyHint') : editor.pending}</p>{/if}
        </div>
        <div class="block"><IdsOperators {editor} {keyHints} /></div>
        <div class="block grow">
          <IdsPicker {editor} pickers={['parts', 'templates', 'from', 'find']} bind:fromText={fromText_} title={false} {equivalents} onfromimage={readFromImage}>
            {#snippet fromAction()}
              <button type="button" class="ui-button from-image-toggle" data-size="icon" disabled={editor.disabled} aria-pressed={imageReaderOpen}
                title={t('app.fromImage.toggle')} aria-label={t('app.fromImage.toggle')}
                onclick={() => { imageReaderOpen = !imageReaderOpen }}>
                <Icon name="image" size={18} />
              </button>
            {/snippet}
            {#snippet fromBeforeTree()}
              {#if imageReaderOpen}
                <GlyphImageReader bind:this={imageReader} disabled={editor.disabled} {t}
                  onread={ids => { fromText_ = ids }} onclose={() => { imageReaderOpen = false }} />
              {/if}
            {/snippet}
          </IdsPicker>
        </div>
      </section>

      <div class="column-gap input-gap">
        <ColumnSplitter value={columns.input} min={MIN_INPUT} max={columns.inputMax} label={t('app.panels.resizeWidth', { panel: t('app.input') })}
          controls="input-panel" onchange={width => resizeColumn('input', width)} onreset={() => resizeColumn('input', null)} />
      </div>

      <div class="middle" id="compose-panel" class:phone-active={phonePane === 'compose'} bind:this={middleEl} style:--upper="{split}%">
        <section class="pane tree" aria-label={t('ids.structure')}>
          <div class="view-tabs" role="tablist" aria-label={t('ids.view.label')}>
            <button type="button" role="tab" id="shape-tab" aria-selected={view === 'shape'} aria-controls="shape-panel" tabindex={view === 'shape' ? 0 : -1}
              onclick={() => view = 'shape'} onkeydown={viewKey}>{t('ids.view.shape')}</button>
            <button type="button" role="tab" id="tree-tab" aria-selected={view === 'tree'} aria-controls="tree-panel" tabindex={view === 'tree' ? 0 : -1}
              onclick={() => view = 'tree'} onkeydown={viewKey}>{t('ids.view.tree')}</button>
          </div>
          {#if view === 'shape'}
            <div class="tree-stage" data-character-info-avoid role="tabpanel" id="shape-panel" aria-labelledby="shape-tab">
              <div class="tree-box"><IdsTree {editor} {keyHints} variations variationsHref={entry => `./ucv.html?lang=${locale}#ucv-${entry}`} char={described} /></div>
            </div>
          {:else}
            {#key activeId}
              <div class="tree-list" role="tabpanel" id="tree-panel" aria-labelledby="tree-tab"><IdsTreeList {editor} /></div>
            {/key}
          {/if}
          <div class="block tools-row"><IdsPartTools {editor} {keyHints} bind:slot status={false} variations variationsHref={entry => `./ucv.html?lang=${locale}#ucv-${entry}`} /></div>
        </section>
        <div class="split" role="separator" aria-orientation="horizontal" aria-label={t('app.panels.resize')} title={`${t('app.panels.resize')} (${Math.round(split)}%)`}
          aria-valuemin="35" aria-valuemax="78" aria-valuenow={Math.round(split)} tabindex="0"
          onpointerdown={splitStart} onpointermove={splitMove} onpointerup={splitEnd} onpointercancel={splitEnd}
          onkeydown={splitKey} ondblclick={splitReset}>
          <span class="grip" aria-hidden="true"></span>
        </div>
        <section class="pane results" class:structural={searchMode !== 'current'} aria-label={t('ids.search.title')} bind:this={resultsPane}>
          <div class="search-modes" aria-label={t('ids.search.title')}>
            <button type="button" aria-pressed={searchMode === 'current'} onclick={() => searchMode = 'current'}>{t('ids.search.title')}</button>
            <button type="button" aria-pressed={searchMode === 'component'} onclick={() => searchMode = 'component'}>{t('app.componentLookup.title')}</button>
            <button type="button" aria-pressed={searchMode === 'structure'} onclick={() => searchMode = 'structure'}>{t('ids.structural.title')}</button>
            <button type="button" aria-pressed={searchMode === 'recombine'} onclick={() => searchMode = 'recombine'}>{t('ids.recombine.title')}</button>
            {#if ziToolsHref}
              <a class="search-site" href={ziToolsHref} target="_blank" rel="noopener noreferrer">{t('info.site.zitools')}<span class="out" aria-hidden="true">↗</span></a>
            {/if}
          </div>
          {#if searchMode === 'component'}
            <ComponentLookup {adapter} {messages} {locale} {t} onopen={hit => openSequence(hit.sequence)} ontake={hit => { fromText_ = hit.char }} />
          {:else if searchMode === 'structure'}
            <IdsStructuralSearch {adapter} {messages} {locale} onopen={hit => openSequence(hit.sequence)} ontake={hit => { fromText_ = hit.char }} />
          {:else if searchMode === 'recombine'}
            <IdsRecombine {adapter} {messages} {locale} onopen={hit => openSequence(hit.sequence)} ontake={hit => { fromText_ = hit.char }} />
          {:else}
          <h2 class="label" class:label-glyph={componentLookup?.kind === 'parts' || Boolean(searchQuery)}>{componentLookup?.kind === 'parts' ? t('ids.search.partsOf', { char: componentLookup.char }) : searchQuery ? t('ids.search.containing', { sequence: componentLookup?.char ?? searchQuery }) : t('ids.search.title')}</h2>
          <IdsSearch {adapter} query={searchQuery} {messages} {locale}
            onopen={hit => openSequence(hit.sequence)} ontake={hit => { fromText_ = hit.char }} />
          {#if searchQuery}
            <section class="similar" aria-labelledby="similar-heading">
              <h3 class="label" id="similar-heading">{t('ids.search.similarTo', { sequence: componentLookup?.char ?? searchQuery })}</h3>
              <IdsSearch {adapter} query={searchQuery} mode="similar" limit={12} {messages} {locale}
                onopen={hit => openSequence(hit.sequence)} ontake={hit => { fromText_ = hit.char }} />
            </section>
          {/if}
          {/if}
        </section>
      </div>
      <div class="column-gap output-gap">
        <ColumnSplitter value={columns.output} min={MIN_OUTPUT} max={columns.outputMax} label={t('app.panels.resizeWidth', { panel: t('app.output') })}
          controls="output-panel" reverse onchange={width => resizeColumn('output', width)} onreset={() => resizeColumn('output', null)} />
      </div>
      <section class="pane output" class:phone-active={phonePane === 'output'} class:adjusting={adjusting} id="output-panel" aria-label={t('app.output')}>
        <div class="preview" data-character-info-avoid ondblclick={startAdjust}>
          {#if !large}
            {#key `${activeId}:${face}:${rendition}:${mixed ? JSON.stringify(mix.shares) : ''}`}
              <IdsPreview adapter={previewAdapter} {face} tree={editor.previewTree} chosen={editor.chosen} highlightPath={editor.previewPath} {messages} {locale} notes={false}
                document={currentSession()?.document} session={currentSession()} version={documentTick} bind:scopes bind:slots
                editable={adjusting} onchoose={path => editor.choose(path, { toggle: false })} onedit={layerChanged} bind:drawing bind:emoji bind:cut bind:cutLeaf bind:step={previewStep}>
                {#snippet detailContent()}
                  {#if substituted}
                    <span class="encoded-character substituted-character" lang="ja" title={substituted.sequence}>
                      <span class="substituted-sequence">{editor.whole}</span>
                      <span class="substituted-arrow" aria-hidden="true">→</span>
                      <span class="substituted-canonical">{substituted.sequence}</span>
                      <span class="substituted-arrow" aria-hidden="true">→</span>
                      <span class="substituted-glyph">{substituted.char}</span>
                      <code>{cp(substituted.char)}</code>
                      <button type="button" title={t('app.copyChar', { char: substituted.char })} aria-label={t('app.copyChar', { char: substituted.char })} onclick={() => copy(substituted.char)}><Icon name="copy" size={13} /></button>
                    </span>
                  {/if}
                  {#each encoded as ch (ch)}
                    <span class="encoded-character"><code>{cp(ch)}</code><button type="button" title={t('app.copyChar', { char: ch })} aria-label={t('app.copyChar', { char: ch })} onclick={() => copy(ch)}><Icon name="copy" size={13} /></button></span>
                  {/each}
                  {#each rccMatches as entry (entry.id)}
                    {@const code = rccCode(entry.id)}
                    <span class="encoded-character rcc-character">
                      <a class="rcc-link" href={rccUrl(entry.id, locale)} target="_blank" rel="noopener noreferrer" title={t('app.rcc.open', { code })}><code>{code}</code><span class="out" aria-hidden="true">↗</span></a>
                      <button type="button" title={t('app.copyChar', { char: code })} aria-label={t('app.copyChar', { char: code })} onclick={() => copy(code)}><Icon name="copy" size={13} /></button>
                    </span>
                  {/each}
                  {#if drawnStrokes}
                    <span class="component-counts" title={drawnStrokes.strokes == null ? undefined : t(drawnStrokes.approximate ? 'app.componentStrokes' : 'app.recordedStrokes')}>
                      {#if encoded.length || rccMatches.length}<span class="strokes-sep" aria-hidden="true">·</span>{/if}
                      {t('app.components', { count: drawnStrokes.components })}
                      {#if drawnStrokes.strokes != null}
                        <span class="strokes-sep" aria-hidden="true">·</span>
                        {drawnStrokes.approximate ? '≈ ' : ''}{t('parts.strokeCount', { count: drawnStrokes.strokes })}
                      {/if}
                    </span>
                  {/if}
                {/snippet}
              </IdsPreview>
            {/key}
          {/if}
          <div class="adjust">
            {#if !embed}
            <button type="button" class="adjust-toggle" disabled={editor.tree === null}
              onclick={() => { const tab = current(); if (tab) { keepTabSession(tab); layerOpen = true } }}>{t('app.layers.label')}</button>
            {/if}
            <button type="button" class="adjust-toggle" bind:this={largeButton} aria-haspopup="dialog" aria-controls="large-preview" aria-expanded={large} disabled={editor.tree === null}
              onclick={() => { large = true }}><Icon name="search" size={15} />{t('app.preview.large')}</button>
            {#if !embed}
            <button type="button" class="adjust-toggle" aria-pressed={adjusting} disabled={!canAdjust}
              title={drawing?.cut ? t('ids.adjust.unavailable') : undefined}
              onclick={() => { adjusting = !adjusting }}>{t(adjusting ? 'ids.adjust.done' : 'ids.adjust.title')}</button>
            <button type="button" class="adjust-toggle adjust-report" onclick={() => { reportOpen = true }}><Icon name="mail" size={15} />{t('app.report.title')}</button>
            {/if}
            {#if adjusting}
              <button type="button" disabled={!editor.chosen} onclick={resetChosen}>{t('ids.adjust.reset')}</button>
              <span class="adjust-hint">{t('ids.adjust.hint')}</span>
            {/if}
          </div>
          {@render weightControl('output-font-weight')}
        </div>
        {#if !embed}
        <AssimilationStrip sequence={editor.whole} fontStyle={componentStyle} {rendition} onrendition={next => { rendition = next }} draw={icons} {t} onpick={seq => editor.open(seq)} />
        <PartFills session={currentSession()} version={documentTick} chosen={editor.chosen} disabled={!scopes} draw={icons} {t}
          onchoose={path => editor.choose(path, { toggle: false })} onchange={layerChanged} />
        {/if}
        <dialog id="large-preview" class="large-dialog" bind:this={largeDialog} aria-label={t('app.preview.large')}
          oncancel={() => { large = false }} onclose={() => { large = false; tick().then(() => { if (largeButton && !largeButton.disabled) largeButton.focus(); else largeButton?.closest('.adjust')?.querySelector('button:not(:disabled)')?.focus() }) }}
          onclick={event => {
            if (event.target !== largeDialog || !largeDialog) return
            const box = largeDialog.getBoundingClientRect()
            if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) large = false
          }}>
          <div class="large-bar">
            <button type="button" class="large-close" title={t('app.close')} aria-label={t('app.close')} onclick={() => { large = false }}><Icon name="close" /></button>
            {#if large}{@render fontSwitch(0)}{/if}
            <span class="large-ids" data-sequence={editor.whole} title={editor.whole} aria-label={editor.whole}>
              {#each largeUnits as unit}
                {#if unit.op}<OperatorIcon op={unit.text} size={18} />{:else if unit.vs}<span class="large-vs" data-vs={unit.vs}>{unit.text}<sup aria-hidden="true">{unit.vs}</sup></span>{:else}<span>{unit.text}</span>{/if}
              {/each}
            </span>
            <div class="large-actions">
              <button type="button" class="large-copy" title={`${t('app.copySequence')}: ${editor.whole}`} aria-label={footerCopied ? t('app.copied', { text: '' }).trim() : t('app.copySequence')} onclick={() => copyFooter(editor.whole)}><Icon name={footerCopied ? 'check' : 'copy'} size={14} /></button>
              {#if encoded.length}
                <button type="button" class="large-copy" title={`${t('app.copyPoints')}: ${encoded.map(cp).join(' ')}`} aria-label={t('app.copyPoints')} onclick={() => copyFooter(encoded.map(cp).join(' '))}><Icon name="copy" size={14} /></button>
              {:else if rccMatches.length}
                {#each rccMatches as entry (entry.id)}
                  {@const code = rccCode(entry.id)}
                  <a class="large-rcc" href={rccUrl(entry.id, locale)} target="_blank" rel="noopener noreferrer" title={t('app.rcc.open', { code })}><code>{code}</code><span class="out" aria-hidden="true">↗</span></a>
                {/each}
              {/if}
            </div>
          </div>
          {#if large}
            {@render weightControl('large-font-weight')}
            {#key `${face}:${mixed ? JSON.stringify(mix.shares) : ''}`}
              <IdsPreview adapter={previewAdapter} {face} tree={editor.previewTree} highlightPath={editor.previewPath} {messages} {locale} small={false} notes={false}
                document={currentSession()?.document} session={currentSession()} version={documentTick} editable={false} bind:step={previewStep} />
            {/key}
          {/if}
        </dialog>
        {#if !embed}
        <div class="details">
          <div class="block"><ExportPanel bind:this={exportPanel} {drawing} {scopes} {slots} {emoji} {cut} {cutLeaf} incomplete={exportIncomplete} document={currentSession()?.document} sequence={editor.whole} {t} onnote={note} /></div>
        </div>
        {/if}
      </section>
    </div>
  </main>
  <IdsCharacterInfo root={work} {adapter} tree={editor.tree} {messages} {locale} disabled={editor.disabled} onpick={(part, path) => editor.take(part, path)} customHref={id => `/unencoded?q=${id}`} variationsHref={entry => `./ucv.html?lang=${locale}#ucv-${entry}`}>
    <!-- A part chosen by selecting its text lists what can stand in its place under its card. -->
    {#snippet extra({ path, close, hasFamilies })}
      {#if path && editor.chosenInField && path.join('.') === editor.chosen?.join('.')}<IdsAlternatives {editor} showFamilies={!hasFamilies} variations variationsHref={entry => `./ucv.html?lang=${locale}#ucv-${entry}`} onchoose={close} />{/if}
    {/snippet}
  </IdsCharacterInfo>

</div>

<input bind:this={documentInput} type="file" accept=".json,.ids.json,.svg,.png,application/json,image/svg+xml,image/png" multiple hidden onchange={openDocument} />
<Toast {toast} ondone={() => toast = null} />
<Dialog bind:open={moreOpen} title={t('app.menu')} closeLabel={t('app.close')}>
  <div class="more-sheet">
    <div class="more-row">
      <Menu label={localeName} ariaLabel={`${t('app.language')}: ${localeName}`} icon="globe" items={localeItems} align="end" {keyHints} compact />
    </div>
    <MenuList label={t('app.history.label')} items={historyItems} onpick={() => moreOpen = false} />
    <MenuList label={t('app.file.label')} items={fileItems} open={moreOpen} onpick={() => moreOpen = false} />
    <MenuList label={t('app.edit.label')} items={editItems} onpick={() => moreOpen = false} />
    <MenuList label={t('app.examples.label')} onpick={() => moreOpen = false} items={[
      { label: t('app.examples.open'), icon: 'book', run: () => tabStrip?.openStarter('examples') },
    ]} />
    <MenuList label={t('app.more')} onpick={() => moreOpen = false} items={[
      { label: t('app.sponsor.label'), icon: 'heart', run: () => sponsorOpen = true },
      { label: t('app.about.title'), icon: 'info', run: () => aboutOpen = true },
      { label: t('app.report.title'), icon: 'mail', run: () => reportOpen = true },
    { label: 'Feedback', icon: 'mail', run: () => window.GlyphAtlasFeedback?.open({ subject: editor.whole ? `IDS: ${editor.whole}` : undefined }) },
    ]} />
  </div>
</Dialog>
<AboutDialog bind:open={aboutOpen} {locale} {t} />
<TitleDialog bind:open={titleOpen} title={currentTitle} {t} onsave={saveTitle} />
<SponsorDialog bind:open={sponsorOpen} {locale} {t} />
<PreferencesDialog anchor={settingsButton} bind:open={prefsOpen} {theme} bind:keyHints bind:tintMode bind:composer defaultComposer={COMPOSER_BASE} {t} ontheme={setTheme} />
<ReplacementDialog bind:open={replacementOpen} {adapter} {t} onopen={openSequence} />
<div class="drop-overlay" class:show={dropping} aria-hidden={!dropping}><p>{t('app.file.drop')}</p></div>
<ShareDialog bind:open={shareOpen} link={linkTo(editor.whole, location, currentDocument())} sequence={editor.whole} {t} onnote={note} />
<ReportDialog bind:open={reportOpen} {endpoint} sequence={editor.whole} link={linkTo(editor.whole, location, currentDocument())}
  {drawing} {scopes} {slots} {emoji} {cut} {cutLeaf} version={documentTick} preview={() => work?.querySelector('#output-panel .ids-preview') ?? null} workspace={reportWorkspace}
  {locale} {theme} {face} composer={base} {t} />
<LayerDialog bind:open={layerOpen} {face} session={currentSession()} preview={previewFor(base, true, componentStyle, 'layers', true)} sequence={editor.whole} {t}
  chosenPath={editor.chosen} structure={char => adapter.structure(char)} onchange={layerChanged}
  onchoose={path => editor.choose(path, { toggle: false })} onstructure={layerStructureChanged}
  oncanvas={() => { layerOpen = false; adjusting = true }} />
<Dialog bind:open={pointsOpen} title={t('app.codePoints', { count: points.length })} closeLabel={t('app.close')}>
  <div class="point-sheet">
    <ol class="point-list">{#each points as p, i (i)}<li>{#if p.vs}<span class="point-vs">{p.vs}</span>{:else}<span lang="ja">{p.ch}</span>{/if}<code>{p.cp}</code></li>{/each}</ol>
    <div class="point-actions" style="display:flex;flex-wrap:wrap;gap:6px">
      <button type="button" class="ui-button" onclick={() => copy(points.map(p => p.cp).join(' '))}><Icon name="copy" /><span>{t('app.copyPoints')}</span></button>
      {#if editor.whole}
        {#each /** @type {const} */ ([['unicode', 'Unicode'], ['ivs', 'IVS'], ['babelstone', 'BabelStone']]) as [dialect, label]}
          <button type="button" class="ui-button" onclick={async () => { try { const res = await formatDialect(editor.whole, dialect), turn = res.lossy.find(loss => loss.reason === 'turn-angle'); if (await copy(res.text) && turn) note(t('app.copiedAngle', { form: label, turn: turn.written })) } catch { note(t('app.copyFailed')) } }}><Icon name="copy" /><span>{label}</span></button>
        {/each}
      {/if}
    </div>
  </div>
</Dialog>
<Dialog bind:open={closeAllOpen} title={t('app.tabs.closeAll')} closeLabel={t('app.close')}>
  <p class="confirm-text">{t('app.tabs.closeAllBody')}</p>
  <div class="confirm-actions">
    <button type="button" class="ui-button" data-size="lg" onclick={() => closeAllOpen = false}>{t('app.cancel')}</button>
    <button type="button" class="ui-button" data-size="lg" data-variant="danger" onclick={closeAllTabs}>{t('app.tabs.closeAllConfirm')}</button>
  </div>
</Dialog>

<style>
  .confirm-text{margin:0 0 var(--ui-space-xl);font-size:var(--ui-text-md);line-height:var(--ui-leading-normal)}
  .confirm-actions{display:flex;justify-content:flex-end;gap:var(--ui-space-sm)}
  .search-modes{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-bottom:8px}
  .search-site{margin-inline-start:auto;padding:2px 0;color:var(--ui-color-ink-muted);font-size:11px;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 55%,transparent);text-underline-offset:2px;white-space:nowrap}
  .search-site:hover{color:var(--ui-color-accent);text-decoration-color:currentColor}
  .search-site:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:2px;border-radius:2px}
  .search-site .out{margin-inline-start:3px}
  .similar{margin-top:12px;padding-top:8px;border-top:1px solid var(--ui-color-border)}
  .search-modes button{font:inherit;font-size:12px;padding:5px 9px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-sm);background:transparent;color:inherit;cursor:pointer}
  .search-modes button[aria-pressed=true]{background:var(--ui-color-surface-sunken);font-weight:600}

  .app{display:flex;flex-direction:column;min-height:100dvh}
  .chrome{position:sticky;top:0;z-index:30;background:color-mix(in srgb,var(--ui-color-canvas) 88%,transparent);backdrop-filter:blur(10px)}
  .bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;
    padding:max(8px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) 8px max(16px,env(safe-area-inset-left))}
  .tools,.end,.group{display:flex;align-items:center;gap:6px}
  .group{gap:0;height:32px;border-radius:var(--ui-radius-md);background:var(--ui-color-surface);box-shadow:inset 0 0 0 1px var(--ui-color-border)}
  .group :global(.ui-button){height:32px;border:0;border-left:1px solid var(--ui-color-border);border-radius:0;background:none}
  .group > :global(.ui-button:first-child){border-left:0;border-radius:var(--ui-radius-md) 0 0 var(--ui-radius-md)}
  .group .wide-only:last-child :global(.ui-button){border-radius:0 var(--ui-radius-md) var(--ui-radius-md) 0}
  .group :global(.ui-button:focus-visible){outline-offset:-2px}
  .end{margin-left:0}
  /* The sponsor button: a soft pink pill led by the author's face, with a small heart on it that beats
     now and then, so it stands out from the grey toolbar without shouting. Hovering makes the heart
     bounce and the pill lift. */
  .sponsor{--sp-from:light-dark(#ffe6ef,#3d1a2b);--sp-to:light-dark(#fff0e0,#3a2318);
    --sp-ink:light-dark(#c2185b,#ffb3cd);--sp-line:light-dark(#ffc2d6,#6b2c47);--sp-heart:light-dark(#ff4f88,#ff7aa6);
    display:inline-flex;align-items:center;justify-content:center;gap:9px;flex:none;height:32px;padding:0 14px 0 4px;margin-inline:auto;
    border:1px solid var(--sp-line);border-radius:var(--ui-radius-pill);background:linear-gradient(135deg,var(--sp-from),var(--sp-to));color:var(--sp-ink);font:inherit;font-size:13px;font-weight:650;
    cursor:pointer;white-space:nowrap;box-shadow:0 1px 2px rgb(194 24 91 / .12);transition:transform .18s ease,box-shadow .18s ease}
  .sponsor:hover,.sponsor:focus-visible{transform:translateY(-1px);box-shadow:0 4px 12px rgb(255 79 136 / .28)}
  .sponsor:active{transform:translateY(0) scale(.97)}
  .sponsor:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:2px}
  .sponsor-face{position:relative;flex:none;width:24px;height:24px}
  .sponsor-face img{display:block;width:100%;height:100%;border-radius:50%;object-fit:cover;box-shadow:0 0 0 1.5px light-dark(#fff,#3d1a2b),0 0 0 2.5px var(--sp-line)}
  .sponsor-heart{position:absolute;right:-4px;bottom:-3px;width:12px;height:12px;fill:var(--sp-heart);stroke:light-dark(#fff,#3d1a2b);stroke-width:2.5;paint-order:stroke;
    overflow:visible;transform-origin:50% 60%;animation:sponsor-beat 2.8s ease-in-out infinite}
  .sponsor:hover .sponsor-heart,.sponsor:focus-visible .sponsor-heart{animation:sponsor-bounce .6s ease-in-out infinite}
  .sponsor-label{line-height:1}
  @keyframes sponsor-beat{0%,70%,100%{transform:scale(1)}78%{transform:scale(1.22)}86%{transform:scale(.96)}93%{transform:scale(1.12)}}
  @keyframes sponsor-bounce{0%,100%{transform:translateY(0) scale(1)}40%{transform:translateY(-2px) scale(1.18) rotate(-8deg)}}
  /* Below the full toolbar width the header already wraps; keep Sponsor with the right-hand
     controls there, and centre it in the free space only while the bar stays on one row. */
  @media (min-width:641px) and (max-width:1100px){
    .sponsor{padding:0 11px 0 4px;font-size:12px}
  }
  @media (min-width:641px) and (max-width:1024px){
    .end{margin-left:auto}
    .sponsor{order:1;margin-inline:0;margin-left:auto}
  }
  @media (prefers-reduced-motion:reduce){.sponsor,.sponsor-heart{animation:none!important;transition:none}}
  .wide-only{display:contents}
  .phone-only{display:none}
  .more-sheet{display:flex;flex-direction:column;gap:14px}
  .more-row{display:flex;align-items:center;justify-content:space-between;gap:8px}

  .tabs-slot{display:flex;height:48px;min-width:0;padding-inline:max(6px,env(safe-area-inset-left)) max(16px,env(safe-area-inset-right));overflow:visible;background:var(--ui-color-surface)}
  .workspace{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0}
  .work{flex:1;display:grid;gap:16px;padding:16px;grid-template-columns:minmax(0,1fr);min-width:0}
  .pane{display:flex;flex-direction:column;gap:16px;min-width:0;padding:16px;border-radius:var(--ui-radius-2xl);background:var(--ui-color-surface);box-shadow:var(--ui-shadow-1)}
  .block{display:flex;flex-direction:column;gap:6px;min-width:0}
  .label{margin:0;font-size:11px;font-weight:600;letter-spacing:.03em;color:var(--ui-color-ink-muted)}
  .label-glyph{font-family:var(--ids-font)}
  .label-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:24px}
  .label-actions{display:flex;align-items:center;gap:4px}
  .points-link{display:grid;place-items:center;width:24px;height:24px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-md);background:var(--ui-color-surface);color:var(--ui-color-ink-muted)}
  .points-link:hover{color:var(--ui-color-ink);border-color:var(--ui-color-border-strong)}
  .points-link:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
  .seq-line{position:relative}
  .seq-line :global(.ids-field){width:100%}
  .seq-line :global(.ids-field input){padding-right:44px}
  .seq-line .seq-copy{position:absolute;right:6px;top:8px;display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-radius:var(--ui-radius-sm);background:transparent;color:var(--ui-color-ink-muted);cursor:pointer}
  .seq-line .seq-copy:hover{background:var(--ui-color-surface-sunken);color:var(--ui-color-ink)}
  .seq-line .seq-copy:disabled{color:var(--ui-color-ink-muted);background:none;cursor:default}
  .status{margin:0;font-size:12px;line-height:1.45;color:var(--ui-color-ink-muted)}
  .status.fault{color:var(--ui-color-danger)}
  .view-tabs{display:flex;align-self:flex-start;gap:2px;padding:2px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-md);background:var(--ui-color-surface-sunken)}
  .view-tabs button{height:26px;padding:0 10px;border:0;border-radius:var(--ui-radius-sm);background:none;color:var(--ui-color-ink-muted);font:inherit;font-size:12px;cursor:pointer}
  .view-tabs button[aria-selected="true"]{background:var(--ui-color-surface);color:var(--ui-color-ink);box-shadow:var(--ui-shadow-1)}
  .view-tabs button:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
  .tree-list{flex:1;min-height:0;overflow:hidden;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-lg);background:var(--ui-color-surface-sunken)}
  .tree-stage{display:grid;min-width:0}
  .tree-box{display:grid;width:100%;aspect-ratio:1;margin:0 auto;border-radius:var(--ui-radius-xl);background:var(--ui-color-surface-sunken);border:1px solid var(--ui-color-border);overflow:hidden}
  .tree-box :global(.ids-tree){height:100%;overflow:auto}
  .tree-box :global(.ids-tree-root){width:min(100%,600px)}
  .tree-box{--ids-part-size:clamp(32px,4.2vw,56px)}
  .preview{position:relative;display:grid;width:100%;--ids-preview-size:100%}
  .large-dialog{width:min(80vh,92vw);width:min(80dvh,92vw);max-width:100vw;max-height:100dvh;margin:auto;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-3xl);background:var(--ui-color-surface);color:var(--ui-color-ink);overflow:auto;box-shadow:var(--ui-shadow-2)}
  .large-dialog[open]{display:flex;flex-direction:column;gap:12px}
  .large-dialog::backdrop{background:rgb(0 0 0 / .55)}
  .large-dialog :global(.ids-preview){width:100%;max-width:100%}
  .large-dialog :global(.ids-preview-large){width:100%;border-radius:12px}
  .large-bar{position:sticky;top:max(0px,env(safe-area-inset-top));z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:4px;background:var(--ui-color-surface)}
  .large-bar :global(.font-switch){order:1}
  .large-bar .large-close{order:4}
  .large-close{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0;border:1px solid var(--ui-color-border);border-radius:50%;background:var(--ui-color-surface);color:var(--ui-color-ink);cursor:pointer}
  .large-ids{order:2;flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:1px;font-family:var(--ids-font);font-size:16px;line-height:1.3;color:var(--ui-color-ink);white-space:nowrap;overflow:hidden}
  .large-actions{order:3;display:flex;align-items:center;gap:4px}
  .large-copy{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:1px solid var(--ui-color-border);border-radius:7px;background:var(--ui-color-surface);color:var(--ui-color-ink);cursor:pointer}
  .large-copy:hover{border-color:var(--ui-color-border-strong)}
  .large-copy:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:2px}
  .large-close:hover{border-color:var(--ui-color-border-strong)}
  .large-close:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:2px}
  .encoded-character{display:inline-flex;align-items:center;gap:2px;color:var(--ui-color-ink-muted)}
  .substituted-character{gap:4px;max-width:100%;font-family:var(--ids-font);font-size:13px}
  .substituted-sequence,.substituted-canonical{max-width:10em;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .substituted-arrow{flex:none}
  .substituted-glyph{font-size:16px;color:var(--ui-color-ink)}
  .encoded-character code{font:11px ui-monospace,monospace}
  .encoded-character button{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:var(--ui-radius-xs);background:transparent;color:var(--ui-color-ink-muted);cursor:pointer}
  .encoded-character button:hover{color:var(--ui-color-ink);background:var(--ui-color-surface-hover)}
  .encoded-character button:focus-visible{outline:2px solid var(--ui-color-focus)}
  .rcc-link{display:inline-flex;align-items:baseline;gap:2px;color:var(--ui-color-accent);text-decoration:none}
  .rcc-link code{color:inherit}
  .rcc-link .out{font-size:10px;line-height:1}
  .rcc-link:hover{text-decoration:underline;text-underline-offset:2px}
  .rcc-link:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:2px;border-radius:var(--ui-radius-xs)}
  .large-rcc{display:inline-flex;align-items:baseline;gap:2px;height:28px;padding:0 8px;border:1px solid var(--ui-color-border);border-radius:7px;background:var(--ui-color-surface);color:var(--ui-color-accent);text-decoration:none;font:11px/26px ui-monospace,"SF Mono",Menlo,Consolas,monospace;white-space:nowrap}
  .large-rcc code{color:inherit;font:inherit}
  .large-rcc .out{font-size:10px}
  .large-rcc:hover{border-color:var(--ui-color-border-strong);text-decoration:underline;text-underline-offset:2px}
  .large-rcc:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:2px}
  .component-counts{display:inline-flex;align-items:center;gap:4px;color:var(--ui-color-ink-muted);font:11px ui-monospace,monospace;font-variant-numeric:tabular-nums;white-space:nowrap}
  .component-counts .strokes-sep{opacity:.55}
  .preview :global(.ids-preview-meta){order:-1;align-self:stretch;justify-content:flex-start}
  /* The row keeps its place while the layout is adjusted, so the drawing under it stays where it was. */
  .preview :global(.ids-preview[data-adjusting] .ids-preview-meta){display:flex;visibility:hidden}
  .preview :global(.ids-preview-large){border-radius:var(--ui-radius-xl);background:var(--ui-color-surface-sunken)}
  .adjust{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding-top:8px}
  .adjust button{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border:1px solid var(--ui-color-border);border-radius:8px;background:var(--ui-color-surface);color:var(--ui-color-ink);font:inherit;font-size:12px;cursor:pointer}
  .adjust button:hover:not(:disabled){border-color:var(--ui-color-accent)}
  .adjust button[aria-pressed="true"]{border-color:var(--ui-color-accent);color:var(--ui-color-accent)}
  .adjust button:disabled{opacity:.45;cursor:default}
  .adjust button:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
  .adjust-hint{font-size:11px;color:var(--ui-color-ink-muted)}
  .weight-bar{display:flex;align-items:center;gap:8px;padding-top:8px}
  .weight-label{flex:none;font-size:12px;color:var(--ui-color-ink-muted);white-space:nowrap}
  .weight-range{flex:1;min-inline-size:96px;--fill:41.18%;--slider-dir:to right;touch-action:pan-y}
  .weight-range:dir(rtl){--slider-dir:to left}
  .weight-range::-webkit-slider-runnable-track{background:linear-gradient(var(--slider-dir),var(--ui-color-accent) var(--fill),var(--ui-color-border-strong) var(--fill))}
  .weight-range::-moz-range-progress{block-size:4px;border-radius:var(--ui-radius-pill);background:var(--ui-color-accent)}
  .weight-range:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:3px}
  .weight-value{flex:none;width:3.2em;text-align:end;color:var(--ui-color-ink-muted);font:11px ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-variant-numeric:tabular-nums}
  .weight-reset{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:1px solid var(--ui-color-border);border-radius:6px;background:var(--ui-color-surface);color:var(--ui-color-ink-muted);cursor:pointer}
  .weight-reset:disabled{visibility:hidden;pointer-events:none}
  .weight-reset:hover{border-color:var(--ui-color-accent);color:var(--ui-color-accent)}
  .weight-reset:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
  .details{display:flex;flex-direction:column;gap:16px;min-width:0}
  .replacement-link{align-self:flex-start;padding:2px 0;border:0;background:transparent;color:var(--ui-color-accent);font:inherit;font-size:12px;cursor:pointer}
  .ids-levels{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .ids-level-pill{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:2px 3px 2px 8px;border:1px solid var(--ui-color-border);border-radius:8px;background:var(--ui-color-surface-sunken,var(--ui-color-surface));color:var(--ui-color-ink)}
  .ids-level-name{font-size:11px;color:var(--ui-color-ink-muted);white-space:nowrap}
  .ids-level-seq{font-family:var(--ids-font);font-size:15px;line-height:1.35;overflow-wrap:anywhere;user-select:text}
  .ids-level-copy{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border:1px solid var(--ui-color-border);border-radius:6px;background:var(--ui-color-surface);color:var(--ui-color-ink-muted);font:inherit;font-size:11px;line-height:1.3;white-space:nowrap;cursor:pointer}
  .ids-level-copy:hover{border-color:var(--ui-color-accent);color:var(--ui-color-accent)}
  .ids-level-copy.copied{border-color:var(--ui-color-accent);color:var(--ui-color-accent)}
  .ids-level-copy:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
  .replacement-link:hover{text-decoration:underline}
  .replacement-link:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:2px}
  .points-btn{height:24px;padding:0 8px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-md);background:var(--ui-color-surface);color:var(--ui-color-ink-muted);font:inherit;font-size:12px;white-space:nowrap;cursor:pointer}
  .points-btn:hover{color:var(--ui-color-ink);border-color:var(--ui-color-border-strong)}
  .points-btn:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
  .seal-reconstructed{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:2px}
  .seal-badge{display:inline-flex;align-items:center;height:22px;padding:0 7px;border-radius:var(--ui-radius-sm);background:var(--ui-color-accent-soft);color:var(--ui-color-accent);font-size:11px;font-weight:600;white-space:nowrap}
  .seal-swaps{display:inline-flex;align-items:center;gap:4px}
  .seal-swap-chip{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:3px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-sm);background:var(--ui-color-surface);color:var(--ui-color-ink);font-family:var(--ids-font,var(--cjk-sans));font-size:15px;line-height:1;cursor:pointer}
  .seal-swap-chip:hover{border-color:var(--ui-color-border-strong);background:var(--ui-color-surface-hover)}
  .seal-swap-chip:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
  .point-sheet{display:flex;flex-direction:column;gap:14px}
  .point-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:6px 10px;margin:0;padding:0;list-style:none}
  .point-list li{display:flex;align-items:baseline;gap:5px;padding:4px 6px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-sm)}
  .point-list li span{font-family:var(--cjk);font-size:18px}
  .point-list li .point-vs{padding:1px 4px;border-radius:4px;background:var(--ui-color-accent-soft);color:var(--ui-color-accent);font:600 10px/1.3 var(--ui-font-sans);font-variant-numeric:tabular-nums}
  .large-vs{display:inline-flex;align-items:baseline;gap:1px}
  .large-vs sup{font:600 9px/1 var(--ui-font-sans);color:var(--ui-color-accent);vertical-align:super}
  code{font:12px ui-monospace,"SF Mono",Menlo,Consolas,monospace;color:var(--ui-color-ink-muted)}

  .middle{display:flex;flex-direction:column;gap:16px;min-width:0}
  .column-gap{display:none}
  .split{display:none}
  .results{gap:6px;overflow:auto;min-height:0}
  /* The matches and the similar ones both keep their height; the pane scrolls instead. */
  .results :global(.ids-search-results){flex:none}
  .results :global(.hits){flex:none;overflow:visible}
  .results.structural{overflow:auto}
  .results.structural :global(.hits){overflow:visible;flex:none}
  /* Two columns: input beside the tree and its own search panel; the output under both. */
  @media (min-width:880px){
    .work{grid-template-columns:var(--input-width) 16px minmax(0,1fr);column-gap:0;align-items:stretch}
    .input{grid-column:1;grid-row:1}
    .input-gap{display:block;grid-column:2;grid-row:1}
    .middle{grid-column:3;grid-row:1}
    .output{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}
    /* The panel's parts are what makes it tall: the palette keeps the cap it has on its own, but
       once the panel sits in the workspace row, its grid takes the height it needs. */
    .pane.input :global(.parts-grid),.pane.input :global(.from-found),.pane.input :global(.from-tree){max-height:none;overflow:visible}
    /* The taller panel sets the row's height; the search under the tree fills the rest of its column
       instead of leaving the page's background below it. */
    .results{flex-grow:1}
  }
  /* Three columns filling the window: input, the tree over its own search panel, output. */
  @media (min-width:1280px){
    .app{height:100dvh;min-height:0}
    .work{grid-template-columns:var(--input-width) 16px minmax(0,1fr) 16px var(--output-width);min-height:0;align-items:stretch}
    .output-gap{display:block;grid-column:4;grid-row:1}
    .pane{overflow:auto;min-height:0}
    .middle{display:grid;grid-template-rows:var(--upper,60%) 12px minmax(0,1fr);gap:0;min-height:0}
    .split{display:grid;place-items:center;min-height:var(--ui-space-lg);cursor:row-resize;touch-action:none}
    .split .grip{width:56px;height:5px;border-radius:var(--ui-radius-pill);background:var(--ui-color-border-strong);transition:background-color var(--ui-duration-fast),width var(--ui-duration-fast)}
    .split:hover .grip,.split:focus-visible .grip{background:var(--ui-color-accent);width:72px}
    .split:focus-visible{outline-offset:calc(-1 * var(--ui-ring-width));border-radius:var(--ui-radius-md)}
    .tree{flex:none;justify-content:flex-start}
    /* The stage takes the height the tabs and the tools leave, so the square canvas can be sized
       from it. Sizing that box from the pane's whole height left the fixed cost of the tools out:
       once they wrapped to a second row the box stayed too wide for its row and squeezed the
       canvas, cutting the padding above and below it. The floor keeps a readable canvas when the
       splitter leaves little height; the pane scrolls instead. */
    .tree-stage{flex:1;width:100%;min-height:140px;place-items:center;container-type:size}
    .tree-box{width:min(100%,100cqh)}
    .output{grid-column:5;grid-row:1;display:flex;flex-direction:column;align-items:stretch}
    .results{flex:none;min-height:0;max-height:none;overflow:auto}
    /* The structure's matches and the similar ones both keep their height; the pane scrolls. */
    .results :global(.ids-search-results){flex:none;min-height:auto}
    .results :global(.hits){flex:none;min-height:0;overflow:visible}
    .results :global(.empty){margin:auto}
  }
  .phone-tabs{display:none}
  /* The single-column workspace gets tabs on phones and small tablets, up to the two-column breakpoint. */
  @media (max-width:879px){
    /* Below the toolbar, and because the page scrolls rather than the pane, they keep their place to
       the row's end. Pinned, they leave the grid, so the canvas and their height are set here. */
    .work{background:linear-gradient(to bottom,var(--ui-color-canvas) calc(var(--chrome-height,0px) + var(--phone-tabs-height,51px)),transparent 0)}
    .phone-tabs{display:flex;position:sticky;top:var(--chrome-height,0px);z-index:6;gap:2px;margin:0 -16px;padding:8px 16px;background:var(--ui-color-canvas);border-bottom:1px solid var(--ui-color-border);align-self:start}
    .phone-tabs button{display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:1;height:34px;border:0;border-radius:8px;background:transparent;color:var(--ui-color-ink-muted);font:inherit;font-size:13px;cursor:pointer}
    .phone-tabs button[aria-selected="true"]{background:var(--ui-color-surface);color:var(--ui-color-ink);box-shadow:var(--ui-shadow-1)}
    .phone-tabs button:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
    .work > .pane:not(.phone-active),.work > .middle:not(.phone-active){display:none}
    .work{touch-action:pan-y}
    .work :global(.ids-preview){touch-action:pan-y}
    .output.adjusting :global(.ids-preview){touch-action:none}
  }
  .from-image-toggle{flex:none;inline-size:36px;min-block-size:36px}
  .drop-overlay{position:fixed;inset:0;display:grid;place-items:center;background:color-mix(in srgb,var(--ui-color-canvas) 72%,transparent);backdrop-filter:blur(3px);opacity:0;pointer-events:none;transition:opacity .12s ease;z-index:100}
  .drop-overlay.show{opacity:1}
  .drop-overlay p{margin:0;padding:24px 32px;border:2px dashed var(--ui-color-accent);border-radius:var(--ui-radius-3xl);background:var(--ui-color-surface);color:var(--ui-color-ink);font-size:15px;font-weight:600;box-shadow:var(--ui-shadow-2)}
  @media (max-width:640px){
    .bar{flex-wrap:nowrap;gap:6px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right))}
    .tabs-slot{padding-inline:max(12px,env(safe-area-inset-left)) max(12px,env(safe-area-inset-right))}
    .bar > :global(.site-select){margin-right:auto}
    .wide,.wide-only,.end{display:none}
    .phone-only{display:inline-flex}
    .group > :global(.ui-button:last-of-type){border-radius:0 var(--ui-radius-md) var(--ui-radius-md) 0}
    .work{padding:12px;gap:12px}
    .phone-tabs{margin:0 -12px;padding:8px 12px}
    .pane{padding:14px}
    .sponsor{padding:0 12px 0 4px}
  }
  @media (max-width:460px){
    .sponsor{width:32px;padding:0}
    .sponsor-label{display:none}
    .sponsor-face{width:26px;height:26px}
  }
</style>
