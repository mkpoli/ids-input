<script>
  // A passage set in one face, its descriptions drawn as characters of it: the page lays the text
  // out in a font made for the passage, and the Typst view compiles a document in the same font.
  import { onMount, untrack } from 'svelte'
  import PageHeader from './ui/PageHeader.svelte'
  import Icon from './ui/Icon.svelte'
  import Segmented from './ui/controls/Segmented.svelte'
  import SelectField from './ui/controls/SelectField.svelte'
  import RangeField from './ui/controls/RangeField.svelte'
  import ColorField from './ui/controls/ColorField.svelte'
  import Switch from './ui/controls/Switch.svelte'
  import Dialog from './ui/Dialog.svelte'
  import { translator } from '../src/svelte/index.js'
  import { LOCALES, appMessages } from './lib/locales.js'
  import { load, save } from './lib/storage.js'
  import { FACES } from './lib/typeset/faces.js'
  import { FAMILY, createPassageFonts } from './lib/typeset/font.js'
  import { pieces, typstMarkup } from './lib/typeset/text.js'
  import { download, pngOf, sheetSvg } from './lib/typeset/export.js'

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

  // 蘭 and 稽 written as their descriptions, the way a character without a code point is written.
  const SAMPLE = '永和九年，歲在癸丑，暮春之初，會于會⿰禾⿱尤旨山陰之⿱艹⿵門柬亭，脩禊事也。'
  const kept = load('typeset', null) ?? {}
  const pick = (/** @type {string} */ key, /** @type {any} */ fallback, /** @type {(value: any) => boolean} */ valid) => valid(kept[key]) ? kept[key] : fallback
  const number = (/** @type {number} */ min, /** @type {number} */ max) => (/** @type {any} */ value) => Number.isFinite(value) && value >= min && value <= max

  let text = $state(params.get('text') ?? pick('text', SAMPLE, value => typeof value === 'string'))
  /** @type {import('./lib/typeset/faces.js').Face} */
  let face = $state(pick('face', 'regular', value => FACES.includes(value)))
  let direction = $state(pick('direction', 'horizontal', value => value === 'horizontal' || value === 'vertical'))
  let size = $state(pick('size', 32, number(10, 120)))
  let measure = $state(pick('measure', 16, number(4, 60)))
  let leading = $state(pick('leading', 1.8, number(1, 3)))
  let tracking = $state(pick('tracking', 0, number(-0.2, 1)))
  let ink = $state(pick('ink', '#1d1d21', value => /^#[0-9a-f]{6}$/i.test(value)))
  let paper = $state(pick('paper', '#fffdf7', value => /^#[0-9a-f]{6}$/i.test(value)))
  let transparent = $state(pick('transparent', false, value => typeof value === 'boolean'))
  let view = $state(pick('view', 'page', value => value === 'page' || value === 'typst'))
  let scale = $state(pick('scale', '2', value => ['1', '2', '4'].includes(value)))
  let pageFormat = $state(pick('pageFormat', 'png', value => ['png', 'svg', 'ttf', 'txt'].includes(value)))
  let typstFormat = $state(pick('typstFormat', 'pdf', value => ['pdf', 'svg', 'typ', 'ttf'].includes(value)))
  /** The Typst document, which follows the text and the settings until it is edited. */
  let typstSource = $state(pick('typstSource', '', value => typeof value === 'string'))
  let typstEdited = $state(pick('typstEdited', false, value => typeof value === 'boolean'))
  /** Maximum passage length persisted to localStorage so 48k+ glyph batches never exceed quota. */
  const MAX_STORED_TEXT = 50_000
  $effect(() => save('typeset', {
    ...(text.length <= MAX_STORED_TEXT ? { text } : {}),
    face, direction, size, measure, leading, tracking, ink, paper, transparent, view, scale, pageFormat, typstFormat,
    ...(typstSource.length <= MAX_STORED_TEXT ? { typstSource } : {}),
    typstEdited,
  }))

  const vertical = $derived(view === 'page' && direction === 'vertical')
  const generated = $derived(`#set page(width: ${Math.round(measure * size * (1 + tracking) * 0.75 * 25.4 / 72 + 24)}mm, height: auto, margin: 12mm, fill: ${transparent ? 'none' : `rgb("${paper}")`})
#set text(font: "${FAMILY}", size: ${Math.round(size * 0.75)}pt, tracking: ${tracking}em, fill: rgb("${ink}"))
#set par(leading: ${Math.round((leading - 1) * 100) / 100}em, justify: true)

${typstMarkup(text)}
`)
  $effect(() => { if (!typstEdited) typstSource = generated })

  /** The text the font is for in the current view. */
  const source = $derived(view === 'page' ? text : typstSource)

  // The passage's font, built again when the passage, the face or the direction changes.
  const fonts = createPassageFonts()
  /** @type {import('./lib/typeset/font.js').PassageFont | null} */
  let font = $state.raw(null)
  let family = $state('')
  let building = $state(false)
  let paused = $state(false)
  /** @type {import('./lib/typeset/font.js').BatchStatus | null} */
  let batchStatus = $state(null)
  /** @type {string} */
  let problem = $state('')
  let serial = 0
  /** @type {FontFace | null} */
  let shown = null
  let showing = 0
  /** Shows a font once the browser has loaded it, unless a later one is already showing. @param {import('./lib/typeset/font.js').PassageFont} next */
  async function show(next) {
    const mine = ++serial
    const name = `${FAMILY} ${mine}`
    const face = new FontFace(name, next.bytes)
    await face.load()
    if (mine < showing) return
    showing = mine
    document.fonts.add(face)
    if (shown) document.fonts.delete(shown)
    shown = face
    family = name
    font = next
  }

  /** @type {AbortController | null} */
  let running = null
  let timer = 0
  $effect(() => {
    const request = { passage: source, face, vertical }
    paused = false
    clearTimeout(timer)
    timer = window.setTimeout(() => untrack(() => rebuild(request.passage, { face: request.face, vertical: request.vertical })), 250)
  })
  /** @param {string} source @param {{ face: import('./lib/typeset/faces.js').Face, vertical: boolean }} request */
  async function rebuild(source, request) {
    running?.abort()
    const controller = running = new AbortController()
    building = true
    paused = false
    batchStatus = null
    problem = ''
    try {
      const next = await fonts.build(source, {
        ...request,
        signal: controller.signal,
        progress: partial => { if (!controller.signal.aborted) show(partial).catch(() => {}) },
        onStatus: nextStatus => { if (!controller.signal.aborted) batchStatus = nextStatus },
      })
      if (controller.signal.aborted) return
      await show(next)
    } catch (error) {
      if (!controller.signal.aborted) problem = /** @type {Error} */ (error).message
    } finally {
      if (running === controller) { running = null; building = false }
    }
  }
  function pauseBuild() {
    if (!building) return
    paused = true
    running?.abort()
  }
  function resumeBuild() {
    if (!paused) return
    void rebuild(source, { face, vertical })
  }

  // The Typst view: loaded the first time it is opened.
  /** @type {typeof import('./lib/typeset/typst.js') | null} */
  let typst = null
  let typstSvg = $state('')
  let typstErrors = $state(/** @type {string[]} */ ([]))
  let typstLoading = $state(false)
  let typstReady = false
  /** @param {import('./lib/typeset/font.js').PassageFont} passage */
  async function typeset(passage) {
    typstLoading = !typstReady
    try {
      typst ??= await import('./lib/typeset/typst.js')
      const result = await typst.compileTypst(passage.text, passage.bytes, 'svg')
      typstReady = true
      typstErrors = result.errors
      if (result.svg) typstSvg = result.svg
    } catch (error) {
      typstErrors = [/** @type {Error} */ (error).message]
    } finally { typstLoading = false }
  }

  /** Whether the font is the one for the current text, face and direction, every glyph drawn. */
  const current = $derived(Boolean(font && !building && font.source === source && font.face === face && font.vertical === vertical))

  const status = $derived.by(() => {
    if (problem) return problem
    if (paused && batchStatus && batchStatus.total > 0) return `${batchStatus.done} / ${batchStatus.total}`
    if (building && batchStatus && batchStatus.total > 0) {
      const remaining = Math.max(0, batchStatus.total - batchStatus.done)
      return `${t('typeset.drawing', { count: remaining })} (${batchStatus.done} / ${batchStatus.total})`
    }
    if (!font || building && font.pending) return font?.pending ? t('typeset.drawing', { count: font.pending }) : t('typeset.loading')
    const notes = []
    if (font.missing.length) notes.push(t('typeset.missing', { glyphs: font.missing.join(' ') }))
    if (font.failed.size) notes.push(t('typeset.failed', { items: [...font.failed.keys()].join(' ') }))
    return notes.join(' · ')
  })

  /** @type {HTMLElement} */
  let sheet
  let saving = $state(false)
  const stem = 'ids-typeset'
  async function saveFile() {
    if (!font || !current) return
    saving = true
    try {
      const format = view === 'page' ? pageFormat : typstFormat
      if (format === 'ttf') return download(new Blob([/** @type {BlobPart} */ (font.bytes)], { type: 'font/ttf' }), `${stem}.ttf`)
      if (format === 'txt') return download(new Blob([font.text], { type: 'text/plain;charset=utf-8' }), `${stem}.txt`)
      if (format === 'typ') return download(new Blob([font.text], { type: 'text/plain;charset=utf-8' }), `${stem}.typ`)
      if (view === 'typst') {
        typst ??= await import('./lib/typeset/typst.js')
        if (format === 'svg') return download(new Blob([typstSvg], { type: 'image/svg+xml' }), `${stem}.svg`)
        const result = await typst.compileTypst(font.text, font.bytes, 'pdf')
        if (result.pdf) download(new Blob([/** @type {BlobPart} */ (result.pdf)], { type: 'application/pdf' }), `${stem}.pdf`)
        else typstErrors = result.errors
        return
      }
      const fallback = getComputedStyle(sheet).fontFamily
      const drawn = sheetSvg(sheet, { glyphs: font.glyphs, size, ink, paper: transparent ? null : paper, vertical, fallback })
      if (format === 'svg') return download(new Blob([drawn.svg], { type: 'image/svg+xml' }), `${stem}.svg`)
      download(await pngOf(drawn.svg, drawn.width, drawn.height, Number(scale)), `${stem}.png`)
    } catch (error) {
      problem = /** @type {Error} */ (error).message
    } finally { saving = false }
  }

  const faceOptions = $derived(FACES.map(value => ({ value, label: t(`app.font.${value}`) })))
  const pageFormats = [{ value: 'png', label: 'PNG' }, { value: 'svg', label: 'SVG' }, { value: 'ttf', label: 'TTF' }, { value: 'txt', label: 'TXT' }]
  const typstFormats = [{ value: 'pdf', label: 'PDF' }, { value: 'svg', label: 'SVG' }, { value: 'typ', label: 'Typst' }, { value: 'ttf', label: 'TTF' }]
  const format = $derived(view === 'page' ? pageFormat : typstFormat)
  const formatLabel = $derived((view === 'page' ? pageFormats : typstFormats).find(option => option.value === format)?.label ?? '')

  onMount(() => () => { running?.abort(); clearTimeout(timer); if (shown) document.fonts.delete(shown) })
  // Opening the Typst view sets the document in the current font, or waits for the next one.
  $effect(() => { if (view === 'typst' && current) untrack(() => typeset(/** @type {any} */ (font))) })

  /** The passage in the font's code points: what the font does not draw yet stays as written. */
  const cells = $derived.by(() => {
    let at = 0
    return pieces(text).map(piece => {
      const start = at
      at += piece.text.length
      const codePoint = font?.pua.get(piece.text)
      const glyph = codePoint !== undefined && font?.glyphs.has(codePoint) ? String.fromCodePoint(codePoint) : piece.text
      return { ...piece, start, glyph, editable: !/^\s+$/u.test(piece.text) }
    })
  })

  // Any character of the page opens the IDS input on it; Use writes the sequence in its place.
  /** @type {{ text: string, description: boolean, start: number } | null} */
  let editing = $state(null)
  let editOpen = $state(false)
  /** @type {HTMLElement | null} */
  let editAnchor = $state(null)
  /** @type {Promise<typeof import('./ui/TypesetEditor.svelte')> | null} */
  let editorModule = null
  /** The character the arrow keys are on: the one place in the page the Tab key stops. */
  let focusAt = $state(0)
  /** @param {number} index @param {HTMLElement} element */
  function edit(index, element) {
    const piece = cells[index]
    if (!piece?.editable) return
    // The character already being edited keeps its edit.
    if (editOpen && editing?.start === piece.start && editing.text === piece.text) return
    editorModule ??= import('./ui/TypesetEditor.svelte')
    focusAt = index
    editing = { text: piece.text, description: piece.description, start: piece.start }
    editAnchor = element
    editOpen = true
  }
  /** @param {string} sequence */
  function use(sequence) {
    const target = editing
    editOpen = false
    if (!target || !sequence || text.slice(target.start, target.start + target.text.length) !== target.text) return
    text = text.slice(0, target.start) + sequence + text.slice(target.start + target.text.length)
  }
  /** @param {KeyboardEvent} event @param {number} index */
  function moveFocus(event, index) {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); edit(index, /** @type {HTMLElement} */ (event.currentTarget)); return }
    // Down follows the text in vertical columns, and Left goes on to the next column.
    const step = (vertical
      ? { ArrowDown: 1, ArrowLeft: 1, ArrowUp: -1, ArrowRight: -1 }
      : { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 })[event.key] ?? { Home: -Infinity, End: Infinity }[event.key]
    if (!step) return
    event.preventDefault()
    const editable = cells.flatMap((piece, i) => piece.editable ? [i] : [])
    const here = editable.indexOf(index)
    const next = editable[Math.max(0, Math.min(editable.length - 1, Number.isFinite(step) ? here + step : step < 0 ? 0 : editable.length - 1))]
    if (next === undefined) return
    focusAt = next
    const target = /** @type {HTMLElement | null} */ (sheet.querySelector(`[data-at="${next}"]`))
    target?.focus()
  }
  const firstEditable = $derived(cells.findIndex(piece => piece.editable))
  const tabStop = $derived(cells[focusAt]?.editable ? focusAt : firstEditable)
</script>

<svelte:head>
  <title>{t('typeset.title')} — {t('app.title')}</title>
</svelte:head>

<div class="page">
  <PageHeader page="typeset" title={t('typeset.title')} {t} bind:locale />

  <main>
    <section class="stage" aria-label={t('typeset.preview')}>
      <div class="bar">
        <Segmented label={t('typeset.view')} bind:value={view}
          options={[{ value: 'page', label: t('typeset.page'), icon: 'document' }, { value: 'typst', label: 'Typst', icon: 'type' }]} />
        <p class="status" role="status" aria-live="polite">
          {#if building || typstLoading}<span class="spinner" aria-hidden="true"></span>{/if}
          {typstLoading ? t('typeset.typstLoading') : status}
        </p>
        {#if (building || paused) && batchStatus && batchStatus.total > 32}
          <progress class="batch-progress" max={batchStatus.total} value={batchStatus.done}></progress>
          {#if building}
            <button type="button" class="ui-button" data-size="sm" onclick={pauseBuild}>{t('fontMixer.pause')}</button>
          {:else if paused}
            <button type="button" class="ui-button" data-size="sm" data-variant="primary" onclick={resumeBuild}>{t('fontMixer.resume')}</button>
          {/if}
        {/if}
      </div>

      {#if view === 'page'}
        <div class="desk">
          <div class="sheet" bind:this={sheet} data-ready={current ? '' : undefined} lang="zh" data-face={face} data-vertical={vertical ? '' : undefined}
            style:--family={family ? `'${family}'` : 'none'} style:--size={`${size}px`} style:--leading={leading}
            style:--tracking={`${tracking}em`} style:--measure={measure} style:--ink={ink}
            style:--paper={transparent ? 'transparent' : paper}
            >{#each cells as piece, index (index)}{#if piece.editable}<span class="char" role="button" tabindex={index === tabStop ? 0 : -1} data-at={index}
              title={t('typeset.edit', { char: piece.text })} aria-label={t('typeset.edit', { char: piece.text })}
              onclick={event => edit(index, event.currentTarget)} onkeydown={event => moveFocus(event, index)}>{piece.glyph}</span>{:else}{piece.glyph}{/if}{/each}</div>
        </div>
      {:else}
        <div class="typst">
          <label class="source">
            <span class="ui-label">{t('typeset.source')}</span>
            <textarea class="ui-textarea" data-mono="" spellcheck="false" lang="zh" bind:value={typstSource} oninput={() => { typstEdited = true }}></textarea>
          </label>
          {#if typstEdited}
            <button type="button" class="ui-button reset" data-size="sm" onclick={() => { typstEdited = false; typstSource = generated }}>
              <Icon name="undo" size={14} /><span>{t('typeset.reset')}</span>
            </button>
          {/if}
          <div class="render" aria-label={t('typeset.page')}>
            {#if typstErrors.length}<pre class="errors">{typstErrors.join('\n')}</pre>{/if}
            <!-- The renderer's SVG of the document, set in the passage's own font. -->
            {@html typstSvg}
          </div>
        </div>
      {/if}
    </section>

    <section class="panel" aria-label={t('typeset.settings')}>
      <label class="ui-field">
        <span class="ui-label">{t('typeset.text')}</span>
        <textarea class="ui-textarea text" lang="zh" spellcheck="false" rows="7" bind:value={text}></textarea>
      </label>

      <SelectField label={t('typeset.face')} bind:value={face} options={faceOptions} />
      <div class="ui-field">
        <span class="ui-label">{t('typeset.direction')}</span>
        <Segmented label={t('typeset.direction')} bind:value={direction} disabled={view === 'typst'}
          options={[{ value: 'horizontal', label: t('typeset.horizontal') }, { value: 'vertical', label: t('typeset.vertical') }]} />
      </div>

      <RangeField label={t('typeset.size')} bind:value={size} defaultValue={32} min={10} max={120} step={1}>
        {#snippet valueLabel()}<output>{size} px</output>{/snippet}
      </RangeField>
      <RangeField label={t('typeset.measure')} bind:value={measure} defaultValue={16} min={4} max={60} step={1}>
        {#snippet valueLabel()}<output>{t('typeset.chars', { count: measure })}</output>{/snippet}
      </RangeField>
      <RangeField label={t('typeset.leading')} bind:value={leading} defaultValue={1.8} min={1} max={3} step={0.05}>
        {#snippet valueLabel()}<output>{leading.toFixed(2)}</output>{/snippet}
      </RangeField>
      <RangeField label={t('typeset.tracking')} bind:value={tracking} defaultValue={0} min={-0.2} max={1} step={0.01}>
        {#snippet valueLabel()}<output>{tracking.toFixed(2)} em</output>{/snippet}
      </RangeField>

      <div class="grid">
        <ColorField label={t('app.export.ink')} bind:value={ink} />
        <ColorField label={t('typeset.paper')} bind:value={paper} disabled={transparent} />
      </div>
      <Switch label={t('app.export.bg.none')} bind:checked={transparent} />

      <fieldset class="export">
        <legend class="ui-label">{t('app.export.title')}</legend>
        {#if view === 'page'}
          <Segmented label={t('app.export.format')} bind:value={pageFormat} options={pageFormats} />
          {#if pageFormat === 'png'}
            <Segmented label={t('typeset.scale')} bind:value={scale} options={['1', '2', '4'].map(value => ({ value, label: `${value}×` }))} />
          {/if}
        {:else}
          <Segmented label={t('app.export.format')} bind:value={typstFormat} options={typstFormats} />
        {/if}
        <button type="button" class="ui-button" data-variant="primary" aria-busy={saving ? 'true' : undefined}
          disabled={!current || saving || view === 'typst' && typstFormat === 'svg' && !typstSvg} onclick={saveFile}>
          <Icon name="download" size={14} /><span>{t('app.export.save', { format: formatLabel })}</span>
        </button>
      </fieldset>
    </section>
  </main>

  <Dialog bind:open={editOpen} popover wide anchor={editAnchor} title={editing ? t('typeset.edit', { char: editing.text }) : ''} closeLabel={t('app.close')}>
    {#if editing && editOpen && editorModule}
      {#await editorModule then { default: Editor }}
        {#key editing}
          <Editor piece={editing} {face} {messages} {locale} onuse={use} />
        {/key}
      {/await}
    {/if}
  </Dialog>
</div>

<style>
  .page{display:grid;grid-template-rows:auto minmax(0,1fr);min-block-size:100dvh}
  main{display:grid;grid-template-columns:minmax(0,1fr) minmax(20rem,24rem);min-block-size:0}
  .stage{display:grid;grid-template-rows:auto minmax(0,1fr);gap:var(--ui-space-xl);min-block-size:0;min-inline-size:0;padding:var(--ui-space-3xl)}
  .bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--ui-space-lg)}
  .batch-progress{inline-size:8rem;block-size:6px;accent-color:var(--ui-color-accent)}
  .status{display:flex;align-items:center;gap:var(--ui-space-xs);margin:0;color:var(--ui-color-ink-muted);font-size:var(--ui-text-sm);min-inline-size:0;overflow-wrap:anywhere}
  .spinner{inline-size:12px;block-size:12px;flex:none;border:2px solid var(--ui-color-border-strong);border-block-start-color:var(--ui-color-accent);border-radius:50%;animation:spin .8s linear infinite}
  @keyframes spin{to{transform:rotate(1turn)}}
  @media (prefers-reduced-motion:reduce){.spinner{animation-duration:2.4s}}
  .desk{display:grid;place-items:start center;min-block-size:0;overflow:auto;padding:var(--ui-space-xl);border:1px solid var(--ui-color-border);
    border-radius:var(--ui-radius-lg);background:var(--ui-color-surface-sunken);scrollbar-color:var(--ui-color-scrollbar) transparent;scrollbar-width:thin}
  .sheet{--face:var(--cjk-regular);box-sizing:content-box;padding:calc(var(--size) * 1.2);white-space:pre-wrap;color:var(--ink);background:var(--paper);
    font-family:var(--family),var(--face);font-size:var(--size);line-height:var(--leading);letter-spacing:var(--tracking);
    inline-size:calc(var(--measure) * (1em + var(--tracking)));text-align:justify;text-justify:inter-character;line-break:strict;
    box-shadow:0 1px 2px rgb(0 0 0 / .08),0 8px 24px rgb(0 0 0 / .08);font-kerning:none;font-synthesis:none}
  .sheet[data-face='serif']{--face:var(--cjk-serif)}
  .sheet[data-face='sans']{--face:var(--cjk-sans)}
  .sheet[data-face='woodblock']{--face:var(--cjk-woodblock)}
  .sheet[data-face='fangsong']{--face:var(--cjk-fangsong)}
  .sheet[data-face='pen-writing']{--face:var(--cjk-pen-writing)}
  .sheet[data-vertical]{writing-mode:vertical-rl;text-orientation:upright}
  .char{border-radius:2px;cursor:pointer;outline-offset:1px}
  .char:hover{background:color-mix(in srgb,var(--ink) 10%,transparent)}
  .char:focus-visible{outline:2px solid var(--ui-color-accent)}
  .typst{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);grid-template-rows:minmax(0,1fr) auto;gap:var(--ui-space-lg);min-block-size:0}
  .source{display:grid;grid-template-rows:auto minmax(0,1fr);gap:var(--ui-space-2xs);min-block-size:0}
  .source textarea{block-size:100%;min-block-size:16rem;resize:none;font-family:var(--ui-font-mono),var(--cjk-sans);font-size:var(--ui-text-sm);line-height:1.6}
  .reset{grid-row:2;justify-self:start}
  .render{grid-row:1 / span 2;grid-column:2;min-block-size:0;overflow:auto;padding:var(--ui-space-xl);border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-lg);
    background:var(--ui-color-surface-sunken);scrollbar-color:var(--ui-color-scrollbar) transparent;scrollbar-width:thin}
  .render :global(svg){display:block;inline-size:100%;block-size:auto;box-shadow:0 1px 2px rgb(0 0 0 / .08),0 8px 24px rgb(0 0 0 / .08)}
  .errors{margin:0 0 var(--ui-space-lg);padding:var(--ui-space-md);border-radius:var(--ui-radius-md);background:var(--ui-color-danger-soft);
    color:var(--ui-color-danger);font:var(--ui-text-xs) var(--ui-font-mono);white-space:pre-wrap}
  .panel{display:flex;flex-direction:column;gap:var(--ui-space-2xl);padding:var(--ui-space-3xl);overflow-y:auto;
    border-inline-start:1px solid var(--ui-color-border);background:var(--ui-color-surface);
    scrollbar-color:var(--ui-color-scrollbar) transparent;scrollbar-width:thin}
  .text{font-family:var(--cjk-sans);font-size:var(--ui-text-lg);line-height:1.6;resize:vertical}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:var(--ui-space-lg);align-items:end}
  .export{display:grid;gap:var(--ui-space-md);justify-items:start;min-inline-size:0;margin:0;padding:var(--ui-space-xl) 0 0;border:0;border-block-start:1px solid var(--ui-color-border)}
  output{color:var(--ui-color-ink-muted);font:var(--ui-text-xs) var(--ui-font-mono);font-variant-numeric:tabular-nums}
  @supports not (scrollbar-color:auto){
    .desk::-webkit-scrollbar,.render::-webkit-scrollbar,.panel::-webkit-scrollbar{inline-size:8px;block-size:8px}
    .desk::-webkit-scrollbar-thumb,.render::-webkit-scrollbar-thumb,.panel::-webkit-scrollbar-thumb{background:var(--ui-color-scrollbar);border-radius:4px}
  }
  @media (max-width:860px){
    main{grid-template-columns:1fr}
    .stage,.panel{padding:var(--ui-space-xl)}
    .panel{overflow:visible;border-inline-start:0;border-block-start:1px solid var(--ui-color-border)}
    .desk{max-block-size:70svh}
    .typst{grid-template-columns:1fr}
    .render{grid-column:1;grid-row:auto;max-block-size:70svh}
  }
</style>
