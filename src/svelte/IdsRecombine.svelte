<script>
  // Component recombination search: type 2–3 Han characters (e.g. 搖木) to split them into their
  // top-level components (搖, 木, 扌, 䍃) and find characters formed by recombining those elements
  // (榣 ⿰木䍃, 𢪮 ⿰扌木) plus characters holding a cross-character pair within two levels.
  import { untrack } from 'svelte'
  import { translator } from './i18n.js'
  import { watchFallback, loadFallbackText } from './fallback-font.js'
  import { loadStrokes } from './strokes.js'

  /** @typedef {import('../adapter/types.js').IdsHit} IdsHit */
  /** @typedef {import('../adapter/types.js').RecombinationResult} RecombinationResult */
  /** @type {{ adapter: import('../adapter/types.js').IdsAdapter, initialQuery?: string, messages?: Record<string, string>, locale?: string, limit?: number, delay?: number,
   *   onopen?: (hit: IdsHit) => void, ontake?: (hit: IdsHit) => void }} */
  let { adapter, initialQuery = '搖木', messages, locale = 'en', limit = 120, delay = 200, onopen, ontake } = $props()

  const uid = $props.id()
  const t = $derived(translator(messages, locale))
  let query = $state(untrack(() => initialQuery))
  const asked = $derived(query.trim())
  let strokeLimit = $state('')
  /** @type {HTMLElement | null} */
  let panel = $state(null)
  /** @type {HTMLInputElement | null} */
  let field = $state(null)
  $effect(() => { if (panel) return watchFallback(panel) })
  $effect(() => { loadFallbackText(query, field ? getComputedStyle(field).fontFamily : undefined) })

  /** @type {Map<string, number | null> | null} */
  let strokeCounts = $state.raw(null)
  let strokeLoading = $state(false)
  let strokeFailed = $state(false)
  $effect(() => {
    if (strokeLimit === '') { strokeFailed = false; return }
    if (strokeCounts || strokeLoading || strokeFailed) return
    strokeLoading = true
    loadStrokes()
      .then(counts => { strokeCounts = counts; strokeFailed = false })
      .catch(() => { strokeFailed = true })
      .finally(() => { strokeLoading = false })
  })
  const wantedStrokes = $derived(strokeLimit === '' ? null : Number(strokeLimit))

  /** @type {{ key: string, status: 'idle' | 'loading' | 'ready' | 'failed' | 'invalid', result: RecombinationResult | null }} */
  let found = $state.raw({ key: '', status: 'idle', result: null })
  let asks = 0

  const ALL_LIMIT = Number.MAX_SAFE_INTEGER

  $effect(() => {
    const text = asked
    const find = adapter.findRecombined
    const targetLimit = wantedStrokes === null ? limit : ALL_LIMIT
    if (!text || !find) {
      asks++
      found = { key: text, status: 'idle', result: null }
      return
    }
    const id = ++asks
    const controller = new AbortController()
    untrack(() => { found = { ...found, status: 'loading' } })
    const timer = setTimeout(() => {
      find(text, { limit: targetLimit, signal: controller.signal }).then(
        result => {
          if (id !== asks) return
          found = {
            key: text,
            status: result.problem === 'query' ? 'invalid' : result.problem === 'empty' ? 'idle' : 'ready',
            result,
          }
        },
        () => {
          if (id === asks && !controller.signal.aborted) found = { key: text, status: 'failed', result: null }
        },
      )
    }, delay)
    return () => { clearTimeout(timer); controller.abort() }
  })

  const busy = $derived(found.status === 'loading' || (found.status === 'ready' && wantedStrokes !== null && strokeCounts === null && !strokeFailed && Boolean(asked)))

  /** @param {IdsHit[]} hits */
  function filterHits(hits) {
    const wanted = wantedStrokes, counts = strokeCounts
    if (wanted === null) return hits
    if (!counts) return []
    return hits.filter(hit => counts.get(hit.char) === wanted)
  }

  const elements = $derived(found.result?.elements ?? [])
  const recombinedHits = $derived(found.result ? filterHits(found.result.recombined) : [])
  const containedHits = $derived(found.result ? filterHits(found.result.contained) : [])
  const recombinedCount = $derived(wantedStrokes === null ? (found.result?.totalRecombined ?? 0) : recombinedHits.length)
  const containedCount = $derived(wantedStrokes === null ? (found.result?.totalContained ?? 0) : containedHits.length)

  /** @param {IdsHit} hit */
  function pieces(hit) {
    const chars = [...hit.sequence], marked = chars.map(() => false)
    for (const [a, b] of hit.spans) for (let i = a; i < b; i++) marked[i] = true
    /** @type {{ text: string, marked: boolean }[]} */
    const out = []
    chars.forEach((c, i) => {
      if (out.length && out[out.length - 1].marked === marked[i]) out[out.length - 1].text += c
      else out.push({ text: c, marked: marked[i] })
    })
    return out
  }
  /** @param {string} char */
  const cp = char => `U+${/** @type {number} */ (char.codePointAt(0)).toString(16).toUpperCase().padStart(4, '0')}`
</script>

{#snippet hitGrid(/** @type {IdsHit[]} */ hits)}
  <ol class="hits" class:stale={busy}>
    {#each hits as hit (hit.char)}
      <li class="hit">
        <button type="button" class="open" data-character={hit.char} title={`${t('ids.search.open', { sequence: hit.sequence })} · ${cp(hit.char)}`} draggable="true"
          ondragstart={event => event.dataTransfer?.setData('text/plain', hit.char)} onclick={() => onopen?.(hit)}>
          <span class="char" lang="ja">{hit.char}</span>
          <span class="seq" lang="ja">{#each pieces(hit) as piece, i (i)}{#if piece.marked}<mark>{piece.text}</mark>{:else}{piece.text}{/if}{/each}</span>
          <span class="code">{cp(hit.char)}</span>
        </button>
        {#if ontake}<button type="button" class="take" title={t('ids.search.take', { char: hit.char })} aria-label={t('ids.search.take', { char: hit.char })} onclick={() => ontake?.(hit)}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 4h7v7H4zM13 13h7v7h-7zM14 7h6M17 4v6M4 17h6" /></svg></button>{/if}
      </li>
    {/each}
  </ol>
{/snippet}

<div class="ids-recombine" data-status={busy ? 'loading' : found.status} bind:this={panel}>
  <div class="controls">
    <label class="query-field">
      <span>{t('ids.recombine.input')}</span>
      <input type="text" bind:value={query} bind:this={field} spellcheck="false" autocapitalize="off" autocomplete="off"
        placeholder="搖木" aria-describedby={`${uid}-help`} />
    </label>
    <div class="stroke-limit">
      <label for={`${uid}-strokes`}>{t('ids.search.strokes')}</label>
      <input id={`${uid}-strokes`} type="number" min="1" max="40" inputmode="numeric" autocomplete="off"
        placeholder={t('ids.search.strokesAny')} value={strokeLimit}
        oninput={event => { strokeLimit = event.currentTarget.value }} />
    </div>
  </div>
  <p id={`${uid}-help`} class="help" aria-live="polite">
    {#if found.status === 'failed' || (wantedStrokes !== null && strokeFailed)}<span class="fault">{t('ids.search.failed')}</span>
    {:else if found.status === 'invalid'}<span class="fault">{t('ids.recombine.invalid')}</span>
    {:else}{t('ids.recombine.help')}{/if}
  </p>

  {#if found.status === 'ready' && elements.length}
    <div class="elements" aria-label={t('ids.recombine.elements')}>
      {#each elements as el (el)}<span class="chip" lang="ja">{el}</span>{/each}
    </div>
  {/if}

  {#if found.status === 'ready' && (recombinedHits.length || containedHits.length)}
    {#if recombinedHits.length}
      <section class="group" aria-labelledby={`${uid}-recombined`}>
        <h3 class="group-head" id={`${uid}-recombined`}>{t('ids.recombine.title')} <span class="badge">{recombinedCount}</span></h3>
        {@render hitGrid(recombinedHits)}
      </section>
    {/if}
    {#if containedHits.length}
      <section class="group" aria-labelledby={`${uid}-contained`}>
        <h3 class="group-head" id={`${uid}-contained`}>{t('ids.recombine.within')} <span class="badge">{containedCount}</span></h3>
        {@render hitGrid(containedHits)}
      </section>
    {/if}
  {:else if found.status === 'ready' && !busy && !(wantedStrokes !== null && strokeFailed)}
    <p class="empty-msg">{t('ids.search.count', { count: 0 })}</p>
  {/if}
</div>

<style>
  .ids-recombine{
    --_ink:var(--ids-ink,light-dark(#1c1c22,#ececf2));--_muted:var(--ids-muted,light-dark(#686874,#9d9daa));
    --_line:var(--ids-line,light-dark(#e1e1e8,#2e2e36));--_surface:var(--ids-surface,light-dark(#fff,#1b1b20));
    --_surface-subtle:var(--ids-surface-subtle,light-dark(#f6f6f9,#16161a));--_accent:var(--ids-accent,light-dark(#2944c7,#8ea8ff));
    --_accent-light:var(--ids-accent-light,light-dark(#e9edfd,#232c4c));--_focus:var(--ids-focus,light-dark(#2944c7,#8ea8ff));
    --_fault:var(--ids-fault,light-dark(#b42318,#ff8a80));
    --_font:var(--ids-font,"IDS Numbered","IDS Strokes","IDS Seal","IDS Parts","IDS Tangut","IDS New Korean","IDS Shuishu","IDS Jurchen","IDS Operators","Noto Sans CJK JP","Noto Sans JP","Hiragino Sans","Yu Gothic","Microsoft YaHei","PingFang SC",var(--ids-glyph-fallback, var(--fallback-font, "IDS Fallback")),sans-serif);
    display:flex;flex-direction:column;gap:8px;min-width:0;color:var(--_ink)}
  .controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
  .query-field{display:flex;align-items:center;gap:8px;flex:1;min-width:160px;font-size:12px}
  .query-field input{min-width:0;flex:1;padding:6px 8px;border:1px solid var(--ids-control-border,light-dark(#8a8a96,#6f6f7e));border-radius:7px;background:var(--_surface);color:var(--_ink);font-family:var(--_font);font-size:16px}
  .stroke-limit{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--_muted)}
  .stroke-limit input{width:56px;padding:5px 6px;border:1px solid var(--_line);border-radius:6px;background:var(--_surface);color:var(--_ink);font:inherit;text-align:center}
  input:focus-visible,button:focus-visible{outline:2px solid var(--_focus);outline-offset:1px}
  .help,.empty-msg{margin:0;font-size:11.5px;line-height:1.5;color:var(--_muted)}
  .fault{color:var(--_fault)}
  .elements{display:flex;flex-wrap:wrap;gap:5px}
  .chip{display:inline-flex;align-items:center;justify-content:center;min-width:26px;padding:2px 7px;border:1px solid var(--_line);border-radius:999px;background:var(--_surface-subtle);font-family:var(--_font);font-size:13px;line-height:1.3;color:var(--_ink)}
  .group{display:flex;flex-direction:column;gap:6px}
  .group-head{margin:4px 0 0;font-size:12px;font-weight:600;color:var(--_muted);display:flex;align-items:center;gap:6px}
  .badge{font-variant-numeric:tabular-nums;padding:1px 6px;border-radius:999px;background:var(--_surface-subtle);border:1px solid var(--_line);font-size:11px;font-weight:500}
  .hits{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:6px;margin:0;padding:0;list-style:none;transition:opacity .15s}
  .hits.stale{opacity:.55}
  .hit{position:relative;aspect-ratio:1;min-width:0}
  .hit button{border:1px solid var(--_line);border-radius:10px;background:var(--_surface);color:inherit;font:inherit;cursor:pointer}
  .hit button:hover{border-color:var(--_accent);background:var(--_surface-subtle)}
  .open{width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:6px 5px;text-align:center}
  .char{font-family:var(--_font);font-size:clamp(22px,2.2vw,34px);line-height:1.15}
  .seq{display:block;width:100%;font-family:var(--_font);font-size:10.5px;line-height:1.3;color:var(--_muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .seq mark{background:var(--_accent-light);color:var(--_accent);border-radius:2px;padding:0 1px}
  .code{display:none;font:10.5px/1.3 ui-monospace,"SF Mono",Menlo,Consolas,monospace;color:var(--_muted)}
  .hit:hover .seq,.hit:focus-within .seq{display:none}
  .hit:hover .code,.hit:focus-within .code{display:block}
  .take{position:absolute;top:4px;right:4px;width:24px;height:24px;padding:0;display:grid;place-items:center;opacity:0;transition:opacity .12s}
  .take svg{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .hit:hover .take,.hit:focus-within .take{opacity:1}
  @media (hover:none){.code{display:block}.take{opacity:.85}}
</style>
