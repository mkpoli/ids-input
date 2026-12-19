<script>
  // All faces side by side for the same characters and descriptions: the sets are 千字文, four
  // classical poems, the workshop's examples, and the records unencoded-db holds.
  import { onMount, tick } from 'svelte'
  import PageHeader from './ui/PageHeader.svelte'
  import FontDrawing from './ui/FontDrawing.svelte'
  import { translator } from '../src/svelte/index.js'
  import { LOCALES, appMessages } from './lib/locales.js'
  import { load, save } from './lib/storage.js'
  import { composerPreview } from '@han-compose/composer'
  import { COMPOSER_BASES } from './lib/composer.js'
  import { tianAlias, tianLabel, tianRows, tianSources } from './lib/tian.js'
  import { EXAMPLES } from './lib/examples.js'
  import { RCC_ORIGIN, rccCode, rccUrl } from './lib/rcc.js'
  import { createIconDrawings } from './lib/icons.js'
  import engineOutlines from 'ids-engine-outlines'
  import qianziwen from './lib/font-compare/qianziwen.json'
  import poems from './lib/font-compare/poems.json'
  import unencoded from './lib/font-compare/unencoded.json'

  const params = new URLSearchParams(location.search)
  const wanted = String(params.get('lang') ?? load('locale', null) ?? navigator.language ?? '')
  const traditional = /^zh-(?:Hant|TW|HK|MO)\b/i
  let locale = $state(
    LOCALES.find(([code]) => code === wanted)?.[0]
    ?? (traditional.test(wanted) ? 'zh-Hant' : undefined)
    ?? LOCALES.find(([code]) => wanted.startsWith(code.split('-')[0]))?.[0] ?? 'en')
  $effect(() => save('locale', locale))
  $effect(() => { document.documentElement.lang = locale })
  const messages = $derived(LOCALES.find(([code]) => code === locale)?.[2])
  const t = $derived(translator({ ...appMessages('en'), ...messages, ...appMessages(locale) }, locale))

  const FACES = /** @type {const} */ ([
    { key: 'sans', label: 'app.font.sans' },
    { key: 'serif', label: 'app.font.serif' },
    { key: 'woodblock', label: 'app.font.woodblock' },
    { key: 'fangsong', label: 'app.font.fangsong' },
    { key: 'regular', label: 'app.font.regular' },
    { key: 'pen-writing', label: 'app.font.pen-writing' },
  ])
  const ALL_FACE_KEYS = FACES.map(f => f.key)
  /** @type {Map<string, ReturnType<typeof createIconDrawings>>} */
  const drawings = new Map()
  /** @param {string} style */
  const drawOf = style => {
    if (!drawings.has(style)) drawings.set(style, createIconDrawings(composerPreview({ base: COMPOSER_BASES[style], fontStyle: style, loaders: engineOutlines })))
    return /** @type {ReturnType<typeof createIconDrawings>} */ (drawings.get(style))
  }

  /** @typedef {{ key: string, sequence: string, note: string, rcc?: number }} Row */
  const SETS = [
    {
      id: 'qianziwen', label: 'fontCompare.set.qianziwen', rows: qianziwen.characters.map((char, index) => ({
        key: `qzw-${index}`, sequence: char, note: `${index + 1}`,
      })),
    },
    {
      id: 'poems', label: 'fontCompare.set.poems', rows: poems.flatMap(poem => poem.characters.map((char, index) => ({
        key: `poem-${poem.title}-${index}`, sequence: char, note: `${poem.title} · ${poem.author}`,
      }))),
    },
    {
      id: 'examples', label: 'fontCompare.set.examples', rows: EXAMPLES.map((example, index) => ({
        key: `example-${index}`, sequence: example.sequence, note: example.char ?? '', rcc: !example.char ? example.rcc : undefined,
      })),
    },
    {
      id: 'unencoded', label: 'fontCompare.set.unencoded', rows: unencoded.map(entry => ({
        key: `unencoded-${entry.id}`, sequence: entry.ids ?? '', note: entry.status ?? '', rcc: entry.status === 'encoded' ? undefined : entry.id,
      })),
    },
    { id: 'tian', label: '', rows: tianRows },
  ].map(set => ({ ...set, rows: set.rows.filter(row => row.sequence) }))

  const initialSet = SETS.find(s => s.id === params.get('set'))?.id ?? SETS[0].id
  const initialPage = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const initialQuery = params.get('q') ?? ''
  const initialFacesParam = (params.get('faces') ?? '').split(',').filter(k => ALL_FACE_KEYS.includes(/** @type {any} */ (k)))

  let setId = $state(initialSet)
  let page = $state(initialPage)
  let query = $state(initialQuery)
  let activeFaces = $state(initialFacesParam.length ? initialFacesParam : [...ALL_FACE_KEYS])
  let headTop = $state(0)
  /** @type {{ row: Row, faceKey: string } | null} */
  let inspected = $state(null)
  /** @type {HTMLDialogElement | undefined} */
  let inspectDialog = $state()

  const visibleFaces = $derived(FACES.filter(face => activeFaces.includes(face.key)))
  /** @param {string} key */
  const toggleFace = key => {
    if (activeFaces.includes(key)) {
      if (activeFaces.length <= 1) return
      activeFaces = activeFaces.filter(k => k !== key)
    } else {
      activeFaces = ALL_FACE_KEYS.filter(k => k === key || activeFaces.includes(k))
    }
  }

  const PAGE_SIZE = 20
  const set = $derived(SETS.find(entry => entry.id === setId) ?? SETS[0])
  const trimmedQuery = $derived(query.trim())
  const filteredRows = $derived.by(() => {
    if (!trimmedQuery) return set.rows
    const needle = trimmedQuery.toLowerCase()
    if (set.id === 'tian' && needle === tianAlias.toLowerCase()) return set.rows.slice(0, 1)
    const rccHex = needle.replace(/^r\+/, '')
    const matches = set.rows.filter(row => {
      if (row.sequence.toLowerCase().includes(needle)) return true
      if (row.note && row.note.toLowerCase().includes(needle)) return true
      if (row.rcc !== undefined) {
        const code = rccCode(row.rcc).toLowerCase()
        if (code.includes(needle) || code.slice(2).includes(rccHex) || String(row.rcc) === needle) return true
      }
      return false
    })
    if (matches.length > 0) return matches
    // Allow pasting any character or IDS sequence directly to compare across faces.
    if (!/^r\+[0-9a-f]+$/i.test(trimmedQuery)) {
      return [{ key: `custom-${trimmedQuery}`, sequence: trimmedQuery, note: '' }]
    }
    return []
  })
  const pages = $derived(Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE)))
  const safePage = $derived(Math.min(pages, Math.max(1, page)))
  const shown = $derived(filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE))

  $effect(() => {
    if (page !== safePage) page = safePage
  })

  $effect(() => {
    const next = new URLSearchParams(location.search)
    if (setId !== SETS[0].id) next.set('set', setId)
    else next.delete('set')
    if (safePage > 1) next.set('page', String(safePage))
    else next.delete('page')
    if (trimmedQuery) next.set('q', trimmedQuery)
    else next.delete('q')
    if (activeFaces.length < ALL_FACE_KEYS.length) next.set('faces', activeFaces.join(','))
    else next.delete('faces')
    const qs = next.toString()
    const target = `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`
    if (`${location.pathname}${location.search}${location.hash}` !== target) {
      history.replaceState(null, '', target)
    }
  })

  const toTop = () => window.scrollTo({ top: 0, behavior: 'smooth' })
  /** @param {number} next */
  const go = next => {
    page = Math.min(pages, Math.max(1, next))
    toTop()
  }
  /** @param {string} sequence */
  const openHref = sequence => `./?lang=${locale}&ids=${encodeURIComponent(sequence)}`

  /** @param {Row} row @param {string} faceKey */
  const openInspect = async (row, faceKey) => {
    inspected = { row, faceKey }
    await tick()
    if (inspectDialog && !inspectDialog.open) inspectDialog.showModal()
  }
  const closeInspect = () => {
    if (inspectDialog?.open) inspectDialog.close()
    inspected = null
  }
  /** @param {number} delta */
  const stepInspectFace = delta => {
    if (!inspected) return
    const idx = visibleFaces.findIndex(f => f.key === inspected?.faceKey)
    if (idx < 0) return
    const nextFace = visibleFaces[(idx + delta + visibleFaces.length) % visibleFaces.length]
    inspected = { ...inspected, faceKey: nextFace.key }
  }

  onMount(() => {
    const bar = document.querySelector('header.bar')
    const measure = () => { headTop = bar?.getBoundingClientRect().height ?? 0 }
    measure()
    const observer = bar ? new ResizeObserver(measure) : null
    if (bar && observer) observer.observe(bar)
    window.addEventListener('resize', measure)

    /** @param {KeyboardEvent} event */
    const onKey = event => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (inspectDialog?.open) {
        if (event.key === 'ArrowLeft') { event.preventDefault(); stepInspectFace(-1) }
        else if (event.key === 'ArrowRight') { event.preventDefault(); stepInspectFace(1) }
        return
      }
      const tag = /** @type {HTMLElement | null} */ (event.target)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
      if (event.key === 'ArrowLeft' && safePage > 1) { event.preventDefault(); go(safePage - 1) }
      else if (event.key === 'ArrowRight' && safePage < pages) { event.preventDefault(); go(safePage + 1) }
    }
    window.addEventListener('keydown', onKey)

    // Light-dismiss fallback for browsers without native <dialog closedby="any"> (e.g. Safari).
    const dialog = inspectDialog
    let cleanupFallback = () => {}
    if (dialog && !('closedBy' in HTMLDialogElement.prototype)) {
      /** @param {PointerEvent} e */
      const outside = e => {
        const r = dialog.getBoundingClientRect()
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
      }
      let pressedOutside = false
      /** @param {PointerEvent} e */
      const onDown = e => { pressedOutside = outside(e) }
      /** @param {PointerEvent} e */
      const onUp = e => { if (pressedOutside && outside(e)) dialog.close() }
      dialog.addEventListener('pointerdown', onDown)
      dialog.addEventListener('pointerup', onUp)
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onDown)
        dialog.removeEventListener('pointerup', onUp)
      }
    }

    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('keydown', onKey)
      cleanupFallback()
    }
  })

  const inspectedFace = $derived(inspected ? FACES.find(f => f.key === inspected?.faceKey) ?? FACES[0] : null)
</script>

<svelte:head>
  <title>{t('fontCompare.title')} — {t('app.title')}</title>
</svelte:head>

<div class="page">
  <PageHeader page="font-compare" title={t('fontCompare.title')} {t} bind:locale />

  <main>
    <p class="lead">{t('fontCompare.lead')}</p>

    <div class="controls">
      <label class="select">
        <span>{t('fontCompare.setLabel')}</span>
        <span class="ui-select-wrap">
          <select class="ui-select" bind:value={setId} onchange={() => { page = 1; toTop() }}>
            {#each SETS as entry (entry.id)}<option value={entry.id}>{entry.id === 'tian' ? tianLabel : t(entry.label)} · {entry.rows.length}</option>{/each}
          </select>
        </span>
      </label>

      <label class="search">
        <span class="ui-visually-hidden">{t('sources.use.search')}</span>
        <input
          class="ui-input"
          type="search"
          value={query}
          oninput={event => { query = event.currentTarget.value; page = 1 }}
          placeholder={t('appendix.search')}
          autocomplete="off"
          spellcheck="false"
        />
      </label>

      <div class="faces" role="group" aria-label={t('app.font.label')}>
        {#each FACES as face (face.key)}
          <button
            type="button"
            class="ui-chip"
            data-interactive
            aria-pressed={activeFaces.includes(face.key)}
            aria-current={activeFaces.includes(face.key) ? 'true' : undefined}
            onclick={() => toggleFace(face.key)}
          >{t(face.label)}</button>
        {/each}
      </div>

      <span class="count">{t('fontCompare.count', { shown: shown.length, total: filteredRows.length })}</span>
      <div class="pager">
        <button type="button" class="ui-button" data-size="sm" disabled={safePage <= 1} onclick={() => go(safePage - 1)}>{t('appendix.prev')}</button>
        <label class="page-jump">
          <span class="ui-visually-hidden">{t('fontCompare.page', { page: safePage, pages })}</span>
          <input
            class="ui-input page-input"
            type="number"
            min="1"
            max={pages}
            value={safePage}
            onchange={event => {
              const v = Number.parseInt(event.currentTarget.value, 10)
              if (Number.isFinite(v)) go(v)
            }}
          />
          <span>/ {pages}</span>
        </label>
        <button type="button" class="ui-button" data-size="sm" disabled={safePage >= pages} onclick={() => go(safePage + 1)}>{t('appendix.next')}</button>
      </div>
    </div>

    {#if setId === 'tian'}
      <nav class="witnesses" aria-label={t('sources.title')}>
        <a href={openHref(tianAlias)}><code>{tianAlias}</code> = {t('info.vs.plain')}</a>
        {#each tianSources as source}<a href={source.url} title={source.title}>{source.label}</a>{/each}
      </nav>
    {/if}
    <div class="table-wrap" style:--faces={visibleFaces.length}>
      <div class="table" role="table" aria-label={t('fontCompare.title')}>
        <div class="head" role="row" style:top={`${headTop}px`}>
          <span class="label" role="columnheader">{t('fontCompare.row')}</span>
          {#each visibleFaces as face (face.key)}<span role="columnheader">{t(face.label)}</span>{/each}
        </div>
        {#each shown as row (row.key)}
          <div class="row" role="row">
            <span class="label" role="rowheader">
              <a class="seq-link" href={openHref(row.sequence)} title={t('compare.open')}><b lang="zh">{row.sequence}</b></a>
              {#if row.rcc || row.note}
                <small>{#if row.rcc}<a class="rcc-link" href={rccUrl(row.rcc, locale)} target="_blank" rel="noopener noreferrer" title={t('app.rcc.open', { code: rccCode(row.rcc) })}>{rccCode(row.rcc)}<span aria-hidden="true">↗</span></a>{#if row.note}{' · '}{/if}{/if}{row.note}</small>
              {/if}
            </span>
            {#each visibleFaces as face (face.key)}
              <span class="cell" role="cell">
                <button
                  type="button"
                  class="cell-btn"
                  onclick={() => openInspect(row, face.key)}
                  aria-label={`${row.sequence} — ${t(face.label)}`}
                >
                  <FontDrawing sequence={row.sequence} draw={drawOf(face.key)} label={`${row.sequence} — ${t(face.label)}`} />
                </button>
              </span>
            {/each}
          </div>
        {/each}
      </div>
    </div>

    {#if pages > 1}
      <div class="pager bottom">
        <button type="button" class="ui-button" data-size="sm" disabled={safePage <= 1} onclick={() => go(safePage - 1)}>{t('appendix.prev')}</button>
        <span>{t('fontCompare.page', { page: safePage, pages })}</span>
        <button type="button" class="ui-button" data-size="sm" disabled={safePage >= pages} onclick={() => go(safePage + 1)}>{t('appendix.next')}</button>
      </div>
    {/if}

    <p class="source">
      {t('fontCompare.source')}
      <a href="https://zh.wikisource.org/wiki/千字文" target="_blank" rel="noreferrer">千字文</a>
      {#each poems as poem (poem.title)}· <a href={poem.url} target="_blank" rel="noreferrer">{poem.title}</a>{/each}
      · <a href={RCC_ORIGIN} target="_blank" rel="noreferrer">Rare Character Compendium</a>
    </p>
  </main>
</div>

<dialog
  bind:this={inspectDialog}
  class="inspect-dialog"
  {.../** @type {any} */ ({ closedby: 'any' })}
  aria-labelledby="fc-inspect-title"
  onclose={() => { inspected = null }}
>
  {#if inspected && inspectedFace}
    <div class="inspect-head">
      <div class="inspect-title">
        <h1 id="fc-inspect-title" lang="zh">{inspected.row.sequence}</h1>
        <span class="inspect-meta">
          {t(inspectedFace.label)}
          {#if inspected.row.rcc}
            · <a class="rcc-link" href={rccUrl(inspected.row.rcc, locale)} target="_blank" rel="noopener noreferrer">{rccCode(inspected.row.rcc)}<span aria-hidden="true">↗</span></a>
          {/if}
          {#if inspected.row.note} · {inspected.row.note}{/if}
        </span>
      </div>
      <form method="dialog">
        <button type="submit" class="ui-button" data-size="sm" onclick={closeInspect}>{t('app.close')}</button>
      </form>
    </div>
    <div class="inspect-stage">
      {#key `${inspected.row.key}:${inspected.faceKey}`}
        <FontDrawing sequence={inspected.row.sequence} draw={drawOf(inspected.faceKey)} label={`${inspected.row.sequence} — ${t(inspectedFace.label)}`} />
      {/key}
    </div>
    <div class="inspect-foot">
      <div class="faces" role="group" aria-label={t('app.font.label')}>
        {#each visibleFaces as face (face.key)}
          <button
            type="button"
            class="ui-chip"
            data-interactive
            aria-pressed={inspected.faceKey === face.key}
            aria-current={inspected.faceKey === face.key ? 'true' : undefined}
            onclick={() => { if (inspected) inspected = { ...inspected, faceKey: face.key } }}
          >{t(face.label)}</button>
        {/each}
      </div>
      <a class="ui-button" data-size="sm" href={openHref(inspected.row.sequence)}>{t('compare.open')}</a>
    </div>
  {/if}
</dialog>

<style>
  .witnesses{display:flex;flex-wrap:wrap;gap:6px 20px;margin:0 0 15px;font-size:13px}
  .witnesses a{color:var(--ui-color-accent);text-underline-offset:3px}
  main{inline-size:100%;max-inline-size:1600px;margin-inline:auto;padding:24px max(18px,env(safe-area-inset-right)) 48px max(18px,env(safe-area-inset-left))}
  .lead{max-inline-size:62ch;margin:0 0 20px;color:var(--ui-color-ink-muted)}
  .controls{display:flex;align-items:flex-end;gap:12px 14px;flex-wrap:wrap;margin-block-end:14px}
  .select{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--ui-color-ink-muted)}
  .search{flex:1 1 200px;max-inline-size:280px}
  .search .ui-input{inline-size:100%}
  .faces{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .controls .faces{min-block-size:32px}
  .count{font-size:12px;color:var(--ui-color-ink-muted);margin-inline-start:auto;white-space:nowrap;min-block-size:28px;display:inline-flex;align-items:center}
  .pager{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--ui-color-ink-muted)}
  .pager.bottom{margin-block-start:16px;justify-content:center}
  .page-jump{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
  .page-input{inline-size:58px;block-size:28px;padding-inline:6px;text-align:center;font-size:12px;font-variant-numeric:tabular-nums}
  .table-wrap{container-type:inline-size}
  .table{border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-lg);overflow:clip;background:var(--ui-color-surface)}
  .head,.row{display:grid;grid-template-columns:minmax(104px,.85fr) repeat(var(--faces,6),minmax(0,1fr));align-items:center}
  .head{position:sticky;inset-block-start:0;z-index:2;border-bottom:1px solid var(--ui-color-border);background:var(--ui-color-surface);font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--ui-color-ink-muted);text-align:center}
  .head > span{padding:8px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-inline-size:0}
  .head .label{text-align:start;padding:8px 6px 8px 10px}
  .row{border-bottom:1px solid var(--ui-color-border-faint);transition:background-color 120ms ease}
  .row:hover{background:var(--ui-color-surface-hover)}
  .row:last-child{border-bottom:0}
  .label{display:flex;flex-direction:column;justify-content:center;align-self:stretch;gap:2px;padding:8px 6px 8px 10px;min-inline-size:0}
  .seq-link{color:inherit;text-decoration:none;border-radius:var(--ui-radius-xs)}
  .seq-link:hover{color:var(--ui-color-accent)}
  .seq-link:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:2px}
  .label b{font-size:20px;font-weight:500;overflow-wrap:anywhere}
  .label small{font-size:10px;color:var(--ui-color-ink-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .label .rcc-link,.inspect-meta .rcc-link{color:var(--ui-color-accent);font-family:var(--ui-font-mono);text-decoration:none}
  .label .rcc-link:hover,.inspect-meta .rcc-link:hover{text-decoration:underline;text-underline-offset:2px}
  .label .rcc-link:focus-visible,.inspect-meta .rcc-link:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px;border-radius:var(--ui-radius-xs)}
  .cell{padding:4px;min-inline-size:0;border-inline-start:1px solid var(--ui-color-border-faint)}
  .cell-btn{display:block;inline-size:100%;padding:0;border:0;background:none;border-radius:var(--ui-radius-md);cursor:zoom-in;text-align:start}
  .cell-btn:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:2px}
  .cell-btn:hover :global(.drawing){border-color:var(--ui-color-border-strong)}
  .source{max-inline-size:80ch;margin:18px 0 0;font-size:11px;line-height:1.6;color:var(--ui-color-ink-muted)}
  .source a{color:var(--ui-color-accent);text-decoration:none}

  .inspect-dialog{inline-size:min(560px,calc(100dvw - 24px));max-inline-size:none;max-block-size:calc(100dvh - 24px);margin:auto;padding:16px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-2xl);background:var(--ui-color-surface);color:var(--ui-color-ink);box-shadow:var(--ui-shadow-2)}
  .inspect-dialog[open]{display:flex;flex-direction:column;gap:12px}
  .inspect-dialog:modal{overscroll-behavior:contain}
  .inspect-dialog::backdrop{background:color-mix(in srgb,var(--ui-color-ink) 38%,transparent);backdrop-filter:blur(2px);overflow:hidden;overscroll-behavior:contain}
  .inspect-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
  .inspect-title{display:flex;flex-direction:column;gap:2px;min-inline-size:0}
  .inspect-title h1{margin:0;font-size:24px;font-weight:500;line-height:1.2;overflow-wrap:anywhere}
  .inspect-meta{font-size:12px;color:var(--ui-color-ink-muted)}
  .inspect-stage{inline-size:min(100%,440px);margin-inline:auto}
  .inspect-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}

  @container (inline-size < 1024px){
    .head,.row{grid-template-columns:minmax(84px,.8fr) repeat(var(--faces,6),minmax(0,1fr))}
    .label{padding:6px 6px 6px 8px}
    .head .label{padding:8px 6px 8px 8px}
    .label b{font-size:17px}
  }
  @container (inline-size < 720px){
    .table{overflow-x:auto;overscroll-behavior-x:contain}
    .head,.row{min-inline-size:calc(76px + var(--faces,6) * 108px);grid-template-columns:76px repeat(var(--faces,6),minmax(108px,1fr))}
    .head{position:static}
    .label{position:sticky;inset-inline-start:0;z-index:1;background:var(--ui-color-surface);border-inline-end:1px solid var(--ui-color-border-faint)}
    .row:hover .label{background:var(--ui-color-surface-hover)}
    .head .label{z-index:2}
    .cell{border-inline-start:0;border-inline-end:1px solid var(--ui-color-border-faint)}
    .cell:last-child{border-inline-end:0}
    .label b{font-size:16px}
  }
</style>
