<script module>
  import { variationOf } from '../core/variation.js'
  import { placeAt } from '../core/positional.js'
  import { coveredEntries, variationFamiliesOfPart } from '../core/variation-families.js'
  import { grassShape, partKey } from '@han-compose/composer/variants'
  import { isNode, partAt, write } from '../core/ids.js'

  /** @param {import('./editor.svelte.js').Editor} editor */
  export function grassForm(editor) {
    const { picked: part, chosen, tree } = editor
    if (typeof part === 'string') {
      const varied = variationOf(part)
      return grassShape(varied) ?? grassShape(partKey(varied)) ?? null
    }
    if (!isNode(part) || write(part) !== '⿰十十' || chosen?.at(-1) !== 0) return null
    const parent = partAt(tree, chosen.slice(0, -1))
    return isNode(parent) && ['⿱', '⿳'].includes(parent.op) ? '⺿' : null
  }

  /** Variation families for the chosen part, plus any non-occurrence families of characters it merges to.
   * @param {import('./editor.svelte.js').Editor} editor */
  function familiesFor(editor) {
    const place = editor.chosen ? placeAt(editor.tree, editor.chosen) : null
    const direct = variationFamiliesOfPart(editor.picked, editor.adapter.variationFamilies, { place })
    if (!isNode(editor.picked) || !editor.merges.length) return direct
    const seen = new Set(direct.map(family => family.id))
    const merged = [...direct]
    for (const char of editor.merges) {
      for (const family of variationFamiliesOfPart(char, editor.adapter.variationFamilies, { place })) {
        if (family.occurrence || seen.has(family.id)) continue
        seen.add(family.id)
        merged.push(family)
      }
    }
    return merged
  }

  /** What can stand in place of the editor's chosen part, in groups by how it was found.
   * @param {import('./editor.svelte.js').Editor} editor */
  export function alternativeGroups(editor) {
    const picked = editor.picked, found = editor.alternatives.found
    const part = typeof picked === 'string' ? picked : ''
    const swaps = part || isNode(picked) ? editor.swaps : [], splits = part ? editor.splits : [], merges = isNode(picked) ? editor.merges : []
    const extra = found.filter(({ text }) => !splits.includes(text) && !merges.includes(text) && !swaps.some(swap => swap.char === text))
    return {
      swaps, splits, merges,
      merged: extra.filter(option => option.operation === 'merge'),
      split: extra.filter(option => option.operation === 'expand'),
      layout: extra.filter(option => option.operation === 'layout'),
      both: extra.filter(option => option.operation === 'both'),
    }
  }

  /** Whether the chosen part has alternatives to list, or a search that may still find some.
   * @param {import('./editor.svelte.js').Editor} editor @param {number} [unifiable] how many UCV entries offer a form */
  export function hasAlternatives(editor, unifiable = 0) {
    const groups = alternativeGroups(editor), search = editor.alternatives
    return familiesFor(editor).length > 0 || Boolean(grassForm(editor)) || unifiable > 0 || groups.swaps.length + groups.splits.length + groups.merges.length + groups.merged.length + groups.split.length + groups.layout.length + groups.both.length > 0
      || search.truncated || search.failed
  }
</script>

<script>
  // The alternatives of the editor's chosen part: the components and UCV/NUCV forms that can stand
  // for it (merged into one deduplicated Replace group with inline UCV/NUCV badges and hover/focus
  // details), the descriptions it splits into, the characters it merges to, and recursive
  // combinations of splitting and merging. `onchoose` hears an alternative being used; `onspent`, the
  // search asked for more having found everything. With nothing to offer it shows nothing.
  import { tick } from 'svelte'
  import { codePoints } from '../core/variation.js'
  import IdsPartIcon from './IdsPartIcon.svelte'
  import IdsWritten from './IdsWritten.svelte'
  import IdsVariationFamily from './IdsVariationFamily.svelte'
  import { createUnifiable } from './unifiable.svelte.js'

  /** @typedef {ReturnType<typeof createUnifiable>['entries'][number]} UnifiableEntry */
  /** @typedef {{ key: string, write: string | null, glyph?: string, text?: string, count?: number, ucv: UnifiableEntry[] }} ReplaceItem */

  /** @type {{ editor: import('./editor.svelte.js').Editor, variations?: boolean, showFamilies?: boolean, variationsHref?: ((entry: string) => string) | null, onchoose?: () => void, onspent?: () => void }} */
  let { editor, showFamilies = true, variations = true, variationsHref = null, onchoose, onspent } = $props()
  const t = $derived(editor.t)
  const uid = $props.id()
  const search = $derived(editor.alternatives)
  const unifiable = createUnifiable(() => editor, () => variations)
  const groups = $derived(alternativeGroups(editor))
  const picked = $derived(editor.picked)
  const part = $derived(typeof picked === 'string' ? picked : '')
  const families = $derived(familiesFor(editor))
  const written = $derived(isNode(picked) ? write(picked) : '')
  const subject = $derived(part || written)
  $effect(() => { search.load() })

  /** Unified Replace items: similar-shaped/radical swaps merged with UCV/NUCV forms without duplicates. */
  const replacements = $derived.by(() => {
    /** @type {Map<string, ReplaceItem>} */
    const byWrite = new Map()
    /** @type {ReplaceItem[]} */
    const items = []
    for (const swap of groups.swaps) {
      /** @type {ReplaceItem} */
      const item = { key: `s:${swap.char}`, write: swap.char, text: swap.char, count: swap.count, ucv: [] }
      byWrite.set(swap.char, item)
      items.push(item)
    }
    for (const entry of unifiable.entries) {
      for (const form of entry.forms) {
        if (form.write) {
          const existing = byWrite.get(form.write)
          if (existing) {
            if (!existing.glyph) existing.glyph = form.glyph
            if (!existing.ucv.some(e => e.id === entry.id)) existing.ucv.push(entry)
          } else {
            /** @type {ReplaceItem} */
            const item = { key: `u:${entry.id}:${form.glyph}:${form.write}`, write: form.write, glyph: form.glyph, text: form.text, ucv: [entry] }
            byWrite.set(form.write, item)
            items.push(item)
          }
        } else {
          items.push({ key: `g:${entry.id}:${form.glyph}`, write: null, glyph: form.glyph, ucv: [entry] })
        }
      }
    }
    const covered = showFamilies ? coveredEntries(families) : new Set()
    // A family of the whole part offers its forms by themselves, whichever list else names them.
    const offered = new Set(showFamilies ? families.filter(family => family.occurrence && !family.occurrence.path.length).flatMap(family => family.forms.map(form => form.text)) : [])
    return items.filter(item => !offered.has(item.write ?? '') && (!item.ucv.length || !item.ucv.every(entry => covered.has(entry.id))))
  })

  /** Hover/focus detail popover state (top-layer popover="hint", WCAG 1.4.13 hoverable & dismissible). */
  /** @type {ReplaceItem | null} */ let detailItem = $state.raw(null)
  /** @type {HTMLElement | null} */ let detailAnchor = $state.raw(null)
  /** @type {HTMLElement | null} */ let detailEl = $state(null)
  let detailTop = $state(0), detailLeft = $state(0)
  /** @type {ReturnType<typeof setTimeout> | null} */ let hideTimer = null

  function cancelHide() { if (hideTimer !== null) { clearTimeout(hideTimer); hideTimer = null } }
  function closeDetail() {
    cancelHide()
    detailItem = null
    detailAnchor = null
    if (detailEl?.isConnected && detailEl.matches(':popover-open')) {
      try { detailEl.hidePopover() } catch { /* ignore */ }
    }
  }
  function scheduleHide() {
    cancelHide()
    hideTimer = setTimeout(closeDetail, 120)
  }
  function placeDetail() {
    if (!detailAnchor || !detailEl) return
    const a = detailAnchor.getBoundingClientRect(), b = detailEl.getBoundingClientRect()
    const edge = 8, gap = 6
    const above = a.top - gap - b.height
    detailTop = above >= edge ? above : Math.min(innerHeight - b.height - edge, a.bottom + gap)
    detailLeft = Math.max(edge, Math.min(a.left + a.width / 2 - b.width / 2, innerWidth - b.width - edge))
  }
  /** @param {ReplaceItem} item @param {HTMLElement} anchor */
  async function showDetail(item, anchor) {
    cancelHide()
    detailItem = item
    detailAnchor = anchor
    await tick()
    if (detailItem !== item || !detailEl?.isConnected) return
    try { if (!detailEl.matches(':popover-open')) detailEl.showPopover() } catch { /* fallback if popover unsupported */ }
    placeDetail()
  }
  $effect(() => { void subject; closeDetail() })
  $effect(() => () => closeDetail())

  /** Badge text for an item's UCV/NUCV entries. @param {ReplaceItem} item */
  const badgeOf = item => !item.ucv.length ? '' : item.ucv.some(e => e.kind === 'unifiable') ? 'UCV' : 'NUCV'
  /** Summary title for assistive tech and fallback tooltip. @param {ReplaceItem} item */
  function summaryOf(item) {
    const base = item.write ? `${subject} → ${item.write}` : t('ids.ucv.form', { name: item.glyph ?? '' })
    const refs = item.ucv.map(e => `${e.kind === 'not-unifiable' ? 'NUCV' : 'UCV'} ${e.id}`).join(', ')
    return [base, refs, item.count ? String(item.count) : ''].filter(Boolean).join(' · ')
  }

  /** @param {() => unknown} use */
  function choose(use) { closeDetail(); if (use() !== false) onchoose?.() }
  /** @type {HTMLButtonElement | null} */ let moreButton = $state(null)
  let reading = false
  // The button goes when the list is complete; the host keeps the reader's place.
  $effect(() => {
    if (search.loading || !reading) return
    reading = false
    if (!search.truncated) onspent?.()
  })
</script>

{#if hasAlternatives(editor, unifiable.entries.length)}
<div class="ids-options">
  {#if showFamilies && editor.chosen}{#each families as family (family.id)}<IdsVariationFamily adapter={editor.adapter} part={picked} {t} {family} {variationsHref} disabled={editor.disabled || !editor.currentTree} onreplace={replacement => choose(() => editor.put(replacement, editor.chosen))} onpreview={replacement => { if (replacement !== null && editor.chosen) editor.previewReplacement(replacement, editor.chosen); else editor.clearPreview() }} />{/each}{/if}
  {#if replacements.length}
    <div class="ids-option-group" role="group" aria-labelledby={`${uid}-replace`}>
      <span class="ids-option-label" id={`${uid}-replace`}>{t('ids.alternatives.replace')}</span>
      <div class="ids-option-items">
        {#each replacements as item (item.key)}
          {@const badge = badgeOf(item)}
          {@const outline = item.glyph ? unifiable.outlines?.[item.glyph] : undefined}
          {@const tip = summaryOf(item)}
          {@const ucvIds = item.ucv.length ? item.ucv.map(e => e.id).join(' ') : undefined}
          {#if item.write}
            {@const text = item.write}
            <!-- A component with an identifier is put as written: `take` would read its letters as typed operators. -->
            <button type="button" class="ids-swap" class:ids-swap-ucv={Boolean(badge)} class:ids-unified-form={Boolean(item.ucv.length)}
              data-ucv={ucvIds} data-form={item.glyph} disabled={editor.disabled}
              aria-label={tip} aria-describedby={detailItem === item ? `${uid}-detail` : undefined}
              draggable="true" ondragstart={event => event.dataTransfer?.setData('text/plain', text)}
              onpointerenter={event => showDetail(item, event.currentTarget)} onpointerleave={scheduleHide}
              onfocus={event => showDetail(item, event.currentTarget)} onblur={scheduleHide}
              onclick={() => choose(() => item.text ? editor.take(text) : editor.put(text, editor.chosen))}>
              <span class="ids-swap-glyph">
                {#if item.ucv.length && !item.text}
                  {#if editor.adapter.icon}<IdsPartIcon sequence={text} adapter={editor.adapter} />{:else if outline}<svg viewBox="0 0 200 200" aria-hidden="true"><path d={outline} /></svg>{:else}{text}{/if}
                {:else if item.ucv.length && editor.adapter.icon}
                  <IdsPartIcon sequence={text} adapter={editor.adapter} />
                {:else}
                  {text}
                {/if}
              </span>
              {#if badge}<span class="ids-swap-badge" aria-hidden="true">{badge}</span>{/if}
            </button>
          {:else if outline}
            <span class="ids-swap ids-swap-ucv ids-unified-form ids-swap-readonly" data-ucv={ucvIds} data-form={item.glyph} role="img" aria-label={tip}
              onpointerenter={event => showDetail(item, event.currentTarget)} onpointerleave={scheduleHide}>
              <span class="ids-swap-glyph"><svg viewBox="0 0 200 200" aria-hidden="true"><path d={outline} /></svg></span>
              {#if badge}<span class="ids-swap-badge" aria-hidden="true">{badge}</span>{/if}
            </span>
          {/if}
        {/each}
      </div>
    </div>
  {/if}
  <div class="ids-swap-detail" id={`${uid}-detail`} popover="hint" role="tooltip" bind:this={detailEl}
    style:top={`${detailTop}px`} style:left={`${detailLeft}px`}
    onpointerenter={cancelHide} onpointerleave={scheduleHide}>
    {#if detailItem}
      <div class="ids-detail-head">
        {#if detailItem.write}
          <span class="ids-detail-map">{subject} → {detailItem.write}</span>
          {#if [...detailItem.write].length === 1}<span class="ids-detail-code">{codePoints(detailItem.write)}</span>{/if}
        {:else}
          <span class="ids-detail-map">{t('ids.ucv.form', { name: detailItem.glyph ?? '' })}</span>
        {/if}
      </div>
      {#each detailItem.ucv as entry (entry.id)}
        {@const prefix = entry.kind === 'not-unifiable' ? 'NUCV' : 'UCV'}
        <div class="ids-detail-ucv" data-ucv={entry.id}>
          <div class="ids-detail-tags">
            {#if variationsHref}<a class="ids-unified-entry" href={variationsHref(entry.id)} target="_blank" rel="noreferrer">{prefix} {entry.id}</a>
            {:else}<span class="ids-unified-entry">{prefix} {entry.id}</span>{/if}
            {#if entry.level}<span class="ids-detail-meta">{t('ids.ucv.level', { level: entry.level })}</span>{/if}
            {#if entry.jis}<span class="ids-detail-meta">JIS {entry.jis}</span>{/if}
            {#if entry.hydcd}<span class="ids-detail-meta">HYDCD {entry.hydcd}</span>{/if}
            {#if entry.annexS}<span class="ids-detail-meta">Annex {entry.annexS}</span>{/if}
          </div>
          {#if entry.unified?.length}
            <div class="ids-detail-examples">
              <span class="ids-detail-ex-label">{t('ids.ucv.unified')}</span>
              <span class="ids-detail-ex-chars" lang="ja">{entry.unified.join(' ')}{entry.unifiedMore ? ' …' : ''}</span>
            </div>
          {/if}
        </div>
      {/each}
    {/if}
  </div>
  {#if groups.merges.length || groups.merged.length}
    <div class="ids-option-group" role="group" aria-labelledby={`${uid}-merge`}>
      <span class="ids-option-label" id={`${uid}-merge`}>{t('ids.alternatives.merge')}</span>
      <div class="ids-option-items">
        {#each groups.merges as char (char)}
          <button type="button" class="ids-swap ids-merge" disabled={editor.disabled} title={t('ids.merge', { part: written, char })}
            aria-label={t('ids.merge', { part: written, char })} onclick={() => choose(() => editor.merge(char))}>{char}</button>
        {/each}
        {#each groups.merged as option (option.text)}
          <button type="button" class="ids-swap ids-merge" disabled={editor.disabled} title={t('ids.use')} onclick={() => choose(() => editor.put(option.tree, editor.chosen))}><IdsWritten text={option.text} adapter={editor.adapter} /></button>
        {/each}
      </div>
    </div>
  {/if}
  {#if groups.splits.length || groups.split.length}
    <div class="ids-option-group" role="group" aria-labelledby={`${uid}-split`}>
      <span class="ids-option-label" id={`${uid}-split`}>{t('ids.alternatives.split')}</span>
      <div class="ids-option-items">
        {#each groups.splits as sequence (sequence)}
          <button type="button" class="ids-swap ids-split" disabled={editor.disabled} title={t('ids.split', { part })}
            onclick={() => choose(() => editor.take(sequence))}><IdsWritten text={sequence} adapter={editor.adapter} /></button>
        {/each}
        {#each groups.split as option (option.text)}
          <button type="button" class="ids-swap ids-split" disabled={editor.disabled} title={t('ids.use')} onclick={() => choose(() => editor.put(option.tree, editor.chosen))}><IdsWritten text={option.text} adapter={editor.adapter} /></button>
        {/each}
      </div>
    </div>
  {/if}
  {#if groups.layout.length}
    <div class="ids-option-group" role="group" aria-labelledby={`${uid}-layout`}>
      <span class="ids-option-label" id={`${uid}-layout`}>{t('ids.alternatives.layout')}</span>
      <div class="ids-option-items">
        {#each groups.layout as option (option.text)}
          <button type="button" class="ids-swap ids-split" disabled={editor.disabled} title={t('ids.use')} onclick={() => choose(() => editor.put(option.tree, editor.chosen))}><IdsWritten text={option.text} adapter={editor.adapter} /></button>
        {/each}
      </div>
    </div>
  {/if}
  {#if groups.both.length}
    <div class="ids-option-group" role="group" aria-labelledby={`${uid}-both`}>
      <span class="ids-option-label" id={`${uid}-both`}>{t('ids.alternatives.both')}</span>
      <div class="ids-option-items">
        {#each groups.both as option (option.text)}
          <button type="button" class="ids-swap ids-split" disabled={editor.disabled} title={t('ids.use')} onclick={() => choose(() => editor.put(option.tree, editor.chosen))}><IdsWritten text={option.text} adapter={editor.adapter} /></button>
        {/each}
      </div>
    </div>
  {/if}
  {#if search.truncated}
    <button type="button" class="ids-more" bind:this={moreButton} aria-disabled={search.loading}
      onclick={() => { reading = document.activeElement === moreButton; search.more() }}>{t('ids.alternatives.more')}</button>
  {/if}
  <span class="ids-status" role="status">{search.loading && search.level > 0 ? t('ids.from.searching') : search.failed ? t('ids.from.searchFailed') : ''}</span>
</div>
{/if}

<style>
  .ids-options{
    --_ink:var(--ids-ink,light-dark(#1c1c22,#ececf2));--_muted:var(--ids-muted,light-dark(#686874,#9d9daa));
    --_line:var(--ids-line,light-dark(#e1e1e8,#2e2e36));--_surface:var(--ids-surface,light-dark(#fff,#1b1b20));
    --_accent:var(--ids-accent,light-dark(#2944c7,#8ea8ff));--_focus:var(--ids-focus,light-dark(#2944c7,#8ea8ff));
    --_font:var(--ids-font,"IDS Numbered","IDS Strokes","IDS Seal","IDS Parts","IDS Tangut","IDS New Korean","IDS Shuishu","IDS Jurchen","IDS Operators","Noto Sans CJK JP","Noto Sans JP","Hiragino Sans","Yu Gothic","Microsoft YaHei","PingFang SC",var(--ids-glyph-fallback, var(--fallback-font, "IDS Fallback")),sans-serif);
    display:flex;flex-direction:column;gap:8px;min-width:0;color:var(--_ink)}
  :where(.ids-options) button{font:inherit;color:inherit;border:1px solid var(--_line);border-radius:8px;background:var(--_surface);cursor:pointer}
  :where(.ids-options) button:disabled{cursor:default;opacity:.5}
  :where(.ids-options) button:focus-visible{outline:2px solid var(--_focus);outline-offset:1px}
  .ids-option-group{display:flex;flex-direction:column;gap:4px;min-width:0}
  .ids-option-label{font-size:11px;font-weight:500;letter-spacing:.02em;color:var(--_muted)}
  .ids-option-items{display:flex;flex-wrap:wrap;gap:6px}
  .ids-option-items:has(.ids-swap-badge){padding-top:5px;row-gap:10px}
  .ids-unified-entry{flex:none;font-size:11px;line-height:1;padding:3px 6px;border:1px solid var(--_line);border-radius:5px;color:var(--_muted);white-space:nowrap;text-decoration:none;font-variant-numeric:tabular-nums}
  a.ids-unified-entry:hover{border-color:var(--_accent);color:var(--_accent)}
  .ids-swap{min-width:40px;padding:2px 8px;font-size:22px;line-height:1.25;font-family:var(--_font)}
  .ids-swap:has(.ids-swap-glyph){position:relative;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:44px;height:44px;padding:4px 8px}
  .ids-swap-glyph{display:inline-flex;align-items:center;justify-content:center;font-size:22px;line-height:1;font-family:var(--_font)}
  .ids-swap-glyph svg{width:26px;height:26px;fill:currentColor}
  .ids-swap-badge{position:absolute;top:-6px;right:-4px;padding:1px 4px;border:1px solid color-mix(in srgb,var(--_accent) 55%,var(--_line));border-radius:999px;background:var(--_surface);font:600 8px/1.15 system-ui,sans-serif;letter-spacing:.03em;color:var(--_accent);pointer-events:none}
  .ids-swap-readonly{border:1px dashed var(--_line);border-radius:8px;cursor:default}
  .ids-swap-detail{position:fixed;inset:auto;margin:0;padding:8px 10px;max-width:min(300px,calc(100vw - 16px));border:1px solid var(--_line);border-radius:10px;background:var(--_surface);color:var(--_ink);box-shadow:0 10px 28px -8px rgb(16 16 24 / .32),0 2px 8px rgb(16 16 24 / .14);font-family:system-ui,sans-serif;font-size:12px;line-height:1.35}
  .ids-swap-detail:popover-open{display:flex;flex-direction:column;gap:6px}
  .ids-detail-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
  .ids-detail-map{font-family:var(--_font);font-size:15px;font-weight:500}
  .ids-detail-code{font:11px/1 ui-monospace,"SF Mono",Menlo,Consolas,monospace;color:var(--_muted);white-space:nowrap}
  .ids-detail-ucv{display:flex;flex-direction:column;gap:4px;padding-top:5px;border-top:1px solid var(--_line)}
  .ids-detail-tags{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
  .ids-detail-meta{font-size:11px;line-height:1;padding:3px 6px;border-radius:5px;background:color-mix(in srgb,var(--_line) 45%,transparent);color:var(--_muted);white-space:nowrap;font-variant-numeric:tabular-nums}
  .ids-detail-examples{display:flex;align-items:baseline;gap:6px;font-size:11px;color:var(--_muted)}
  .ids-detail-ex-label{flex:none}
  .ids-detail-ex-chars{font-family:var(--_font);font-size:14px;color:var(--_ink);letter-spacing:.04em}
  .ids-split{max-width:100%;overflow-wrap:anywhere;text-align:left;font-size:16px;color:var(--_muted)}
  .ids-merge{font-weight:500}
  /* A coded component's tile stands clear of the button's edges. */
  .ids-swap :global(.written-part.written-part){display:inline-block;max-width:100%;box-sizing:border-box;padding-block:.1em 0;line-height:1}
  .ids-more{align-self:flex-start;padding:4px 8px;font-size:12px}
  .ids-status{font-size:11px;color:var(--_muted)}
  .ids-status:empty{display:none}
  .ids-swap:not(:disabled):hover{border-color:var(--_accent)}
  @media (pointer: coarse){
    .ids-swap{min-height:44px;padding:4px 10px}
    .ids-more{min-height:44px;padding:8px 12px;font-size:14px}
  }
</style>
