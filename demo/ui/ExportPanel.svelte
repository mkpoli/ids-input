<script>
  // Saving the drawing as a file: SVG, or PNG at a pixel size; a background of none, white, black
  // or any colour; the ink black or white to suit it, or any colour; a margin; empty slots left out
  // unless asked for. The settings are kept for the next visit.
  import { DEFAULTS, SIZES, backgroundOf, inkOf, keepSettings, pngOf, scopedPngOf, scopedSvgOf, scopedTtfOf, storedSettings, svgOf, ttfOf } from '../lib/exporting.js'
  import { formatCodePoint, parseCodePoint } from '../lib/ttf.js'
  import { embedSvgDocument } from '../lib/documents.js'
  import { embedPngDocument } from '../lib/png-document.js'
  import { download, fileName } from '../lib/files.js'
  import Checkbox from './controls/Checkbox.svelte'
  import Segmented from './controls/Segmented.svelte'
  import Swatches from './controls/Swatches.svelte'
  import Icon from './Icon.svelte'

  /** @type {{ drawing?: import('../../src/adapter/types.js').Drawing | null, scopes?: import('../../src/document/index.js').ScopeTree | null, slots?: number[][], emoji?: NonNullable<import('../../src/adapter/types.js').Drawing['emoji']> | null, cut?: string | null, cutLeaf?: number | null, incomplete?: boolean, document?: import('../../src/document/index.js').Document | null, sequence: string, t: (key: string, params?: Record<string, string | number>) => string, onnote: (text: string) => void }} */
  let { drawing = null, scopes = null, slots = [], emoji = null, cut = null, cutLeaf = null, incomplete = false, document = null, sequence, t, onnote } = $props()
  let partial = $state(false)
  let s = $state(storedSettings())
  let touched = $state(false)
  $effect(() => { const settings = $state.snapshot(s); if (touched) keepSettings(settings) })
  const ready = $derived(Boolean(scopes ?? drawing))
  const parsedCp = $derived(parseCodePoint(s.codePoint))
  const canExport = $derived(ready && (!incomplete || partial))
  const canSaveSelected = $derived(canExport && (s.format !== 'ttf' || parsedCp !== null))
  const thumb = $derived(scopes ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(scopedSvgOf(scopes, s, 96, slots, emoji ?? [], cut ?? '', cutLeaf))}` : drawing ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgOf(drawing, s, 96))}` : '')
  const uid = $props.id()

  /** @param {import('../../src/adapter/types.js').Drawing | null} drawing @param {import('../../src/document/index.js').ScopeTree | null} scopes @param {ExportSettings} settings @param {import('../../src/document/index.js').Document | null} document */
  /** @param {import('../../src/adapter/types.js').Drawing | null} drawing @param {import('../../src/document/index.js').ScopeTree | null} scopes @param {ExportSettings} settings @param {string} document @param {NonNullable<import('../../src/adapter/types.js').Drawing['emoji']> | null} emoji @param {string | null} cut @param {number | null} cutLeaf */
  async function pngOutput(drawing, scopes, settings, document, emoji, cut, cutLeaf) {
    const blob = scopes ? await scopedPngOf(scopes, settings, slots, emoji ?? [], cut ?? '', cutLeaf) : await pngOf(/** @type {NonNullable<typeof drawing>} */ (drawing), settings)
    return document ? new Blob([embedPngDocument(await blob.arrayBuffer(), document)], { type: 'image/png' }) : blob
  }

  /** @param {'svg' | 'png' | 'ttf'} [format] */
  export async function save(format) {
    const requested = format ?? s.format
    if (!canExport || (requested === 'ttf' && parsedCp === null)) return
    // The click's drawing, name and settings: the export runs on after the page has moved on.
    const drawn = drawing, drawnScopes = scopes, drawnEmoji = emoji, drawnCut = cut, drawnCutLeaf = cutLeaf, name = sequence, settings = { ...$state.snapshot(s), format: requested }
    try {
      if (settings.format === 'svg') download(new Blob([embedSvgDocument(drawnScopes ? scopedSvgOf(drawnScopes, settings, settings.size, slots, drawnEmoji ?? [], drawnCut ?? '', drawnCutLeaf) : svgOf(/** @type {NonNullable<typeof drawn>} */ (drawn), settings), document)], { type: 'image/svg+xml' }), fileName(name, 'svg'))
      else if (settings.format === 'ttf') download(drawnScopes ? scopedTtfOf(drawnScopes, settings, slots, drawnEmoji ?? [], drawnCut ?? '', drawnCutLeaf) : ttfOf(/** @type {NonNullable<typeof drawn>} */ (drawn), settings), fileName(name, 'ttf'))
      else download(await pngOutput(drawn, drawnScopes, settings, document, drawnEmoji, drawnCut, drawnCutLeaf), fileName(name, 'png'))
    } catch { onnote(t('app.export.failed')) }
  }
  async function copy() {
    if (!canExport) return
    const drawn = drawing, drawnScopes = scopes, drawnEmoji = emoji, drawnCut = cut, drawnCutLeaf = cutLeaf, settings = $state.snapshot(s), format = settings.format.toUpperCase()
    // WebKit drops the click's activation when the page awaits before clipboard.write, and then
    // rejects with NotAllowedError; the PNG is handed over as a promise for the clipboard to settle.
    try {
      if (settings.format === 'svg') await navigator.clipboard.writeText(embedSvgDocument(drawnScopes ? scopedSvgOf(drawnScopes, settings, settings.size, slots, drawnEmoji ?? [], drawnCut ?? '', drawnCutLeaf) : svgOf(/** @type {NonNullable<typeof drawn>} */ (drawn), settings), document))
      else {
        const png = pngOutput(drawn, drawnScopes, settings, document, drawnEmoji, drawnCut, drawnCutLeaf)
        // A write WebKit refuses leaves the PNG it was handed unread; its failure is told by the note.
        png.catch(() => {})
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      }
      onnote(t('app.export.copied', { format }))
    } catch { onnote(t('app.copyFailed')) }
  }
  const BACKGROUNDS = /** @type {const} */ (['none', 'white', 'black', 'custom'])
  const backgroundOptions = $derived(BACKGROUNDS.map(b => ({
    value: b,
    swatch: b,
    ariaLabel: t(`app.export.bg.${b}`),
    title: t(`app.export.bg.${b}`),
  })))
  const inkOptions = $derived([
    { value: 'auto', label: t('app.export.inkAuto'), hint: t('app.export.inkAutoHint'), dot: inkOf(s.ink === 'auto' ? s : { ...s, ink: 'auto' }), title: t('app.export.inkAutoHint') },
    { value: 'custom', label: t('app.export.inkCustom') },
  ])
</script>

<section class="export" aria-labelledby="{uid}-title">
  <h3 id="{uid}-title">{t('app.export.title')}</h3>
  <div class="rows" onchange={() => { touched = true }} oninput={() => { touched = true }}>
    <div class="row">
      <span class="name" aria-hidden="true">{t('app.export.format')}</span>
      <Segmented label={t('app.export.format')} bind:value={s.format}
        options={[{ value: 'svg', label: 'SVG' }, { value: 'png', label: 'PNG' }, { value: 'ttf', label: 'TTF' }]} />
      {#if s.format === 'png'}
        <span class="ui-select-wrap size">
          <select class="ui-select" aria-label={t('app.export.size')} bind:value={s.size}>
            {#each SIZES as size (size)}<option value={size}>{size} px</option>{/each}
          </select>
        </span>
      {/if}
    </div>
    {#if s.format === 'ttf'}
      <div class="row">
        <label class="name" for="{uid}-cp">{t('app.export.codePoint')}</label>
        <input id="{uid}-cp" class="ui-input cp" type="text" bind:value={s.codePoint} placeholder="U+E000" aria-invalid={parsedCp === null} />
        {#if parsedCp === null}<span class="ui-error cp-err">{t('app.export.codePointInvalid')}</span>{:else if s.codePoint.trim().toUpperCase() !== formatCodePoint(parsedCp)}<span class="num cp-badge">{formatCodePoint(parsedCp)}</span>{/if}
      </div>
      <div class="row">
        <label class="name" for="{uid}-font">{t('app.export.fontName')}</label>
        <input id="{uid}-font" class="ui-input font-name" type="text" bind:value={s.fontName} placeholder={DEFAULTS.fontName} />
      </div>
    {:else}
      <div class="row">
        <span class="name" aria-hidden="true">{t('app.export.background')}</span>
        <Swatches label={t('app.export.background')} bind:value={s.background} options={backgroundOptions} />
        {#if s.background === 'custom'}<input class="ui-color" type="color" aria-label={`${t('app.export.background')}: ${t('app.export.bg.custom')}`} bind:value={s.custom} />{/if}
      </div>
      <div class="row">
        <span class="name" aria-hidden="true">{t('app.export.ink')}</span>
        <Segmented label={t('app.export.ink')} bind:value={s.ink} options={inkOptions} />
        {#if s.ink === 'custom'}<input class="ui-color" type="color" aria-label={`${t('app.export.ink')}: ${t('app.export.inkCustom')}`} bind:value={s.inkColour} />{/if}
      </div>
      <div class="row">
        <label class="name" for="{uid}-padding">{t('app.export.padding')}</label>
        <input id="{uid}-padding" class="ui-range" type="range" min="0" max="0.25" step="0.01" bind:value={s.padding}
          ondblclick={() => { s.padding = DEFAULTS.padding; touched = true }} />
        <output class="num" for="{uid}-padding">{Math.round(s.padding * 100)}%</output>
      </div>
      <div class="row check">
        <span class="name" aria-hidden="true"></span>
        <Checkbox bind:checked={s.placeholders} label={t('app.export.placeholders')} />
      </div>
    {/if}
  </div>
  {#if incomplete}
    <p class="ui-error incomplete" role="status">{t('app.export.incomplete')}</p>
    <div class="row check">
      <span class="name" aria-hidden="true"></span>
      <Checkbox bind:checked={partial} label={t('app.export.partial')} />
    </div>
  {/if}
  <div class="actions">
    <span class="thumb" class:none={!backgroundOf(s)} aria-hidden="true">{#if thumb}<img src={thumb} alt="" />{/if}</span>
    <button type="button" class="ui-button" data-size="lg" data-variant="primary" disabled={!canSaveSelected}
      title={canSaveSelected ? undefined : ready ? t('app.export.incomplete') : t('app.export.nothing')} onclick={() => save()}><Icon name="download" size={16} />{t('app.export.save', { format: s.format.toUpperCase() })}</button>
    {#if s.format !== 'ttf'}<button type="button" class="ui-button" data-size="lg" disabled={!canExport} onclick={copy}><Icon name="copy" size={16} />{t('app.export.copy', { format: s.format.toUpperCase() })}</button>{/if}
  </div>
</section>

<style>
  .export{display:flex;flex-direction:column;gap:var(--ui-space-md)}
  h3{margin:0;color:var(--ui-color-ink-muted);font-size:var(--ui-text-xs);font-weight:var(--ui-weight-semibold);letter-spacing:.03em}
  .rows{display:flex;flex-direction:column;gap:var(--ui-space-2xs)}
  .row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--ui-space-md);min-height:var(--ui-control-h-md);font-size:var(--ui-text-sm)}
  .name{flex:none;width:76px;color:var(--ui-color-ink-muted)}
  .check{gap:0;margin-block-start:var(--ui-space-3xs)}
  .check .name{width:76px}
  .check :global(.ui-check-row){min-height:var(--ui-control-h-md);padding-block:0}
  .size{inline-size:auto;min-width:82px;font-size:var(--ui-text-xs)}
  .size :global(.ui-select){font-size:var(--ui-text-xs)}
  .row :global(.ui-range){flex:1;inline-size:auto;min-inline-size:120px}
  .num{width:3em;text-align:right;font-variant-numeric:tabular-nums;color:var(--ui-color-ink-muted)}
  .cp{inline-size:96px;font-family:var(--ui-font-mono);font-size:var(--ui-text-xs)}
  .cp-badge{width:auto;font-family:var(--ui-font-mono);font-size:var(--ui-text-xs)}
  .cp-err{font-size:var(--ui-text-xs)}
  .font-name{flex:1;min-inline-size:140px;font-size:var(--ui-text-xs)}
  .actions{display:flex;flex-wrap:wrap;align-items:center;gap:var(--ui-space-sm)}
  .thumb{display:grid;place-items:center;width:40px;height:40px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-md);overflow:hidden}
  .thumb.none{background:repeating-conic-gradient(#d4d4da 0 25%,#fff 0 50%) 0 0/8px 8px}
  .thumb img{width:100%;height:100%}
  .incomplete{margin:0}
</style>
