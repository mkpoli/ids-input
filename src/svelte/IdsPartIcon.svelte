<script>
  // Draw compound palette entries only when their cells enter the scroll area.
  import { componentDrawing } from '@han-compose/composer/component-forms'
  import { codedCharacter, isComponent, isCustom, parse } from '../core/ids.js'
  import { askDrawable, roughLayout, runPreview } from '../core/preview.js'

  /** @type {{ sequence: string, adapter: import('../adapter/types.js').IdsAdapter, fallbackOutline?: { d: string, viewBox?: string } | null }} */
  let { sequence, adapter, fallbackOutline = null } = $props()
  const uid = $props.id()
  const tree = $derived(parse(sequence, { open: true }).tree ?? null)
  const fallback = $derived(roughLayout(tree))
  let visible = $state(false)
  let drawn = $state.raw(/** @type {import('../adapter/types.js').Drawing | null} */ (null))
  let url = $state(/** @type {string | null} */ (null))

  /** @param {HTMLElement} node */
  function watch(node) {
    if (typeof IntersectionObserver === 'undefined') { visible = true; return }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { visible = true; observer.disconnect() }
    })
    observer.observe(node)
    return { destroy: () => observer.disconnect() }
  }

  $effect(() => {
    // A part written by its code point shows as the character there.
    const text = codedCharacter(sequence, isComponent) || sequence, { icon, drawing } = adapter
    const localDrawing = componentDrawing(text, adapter.fontStyle)
    drawn = localDrawing
    url = null
    if (!visible || localDrawing) return
    const controller = new AbortController()
    runPreview(text, { preview: askDrawable(icon, adapter.drawable), drawing, formed: adapter.formed, signal: controller.signal }, patch => {
      if (patch.url) url = patch.url
      if (patch.drawn) drawn = /** @type {import('../adapter/types.js').Drawing} */ (patch.drawn)
    })
    return () => controller.abort()
  })
</script>

{#snippet glyph(/** @type {{ char: string | null, box: number[], flip: boolean[], turn?: number, lean?: number }} */ leaf)}
  <g transform={`${leaf.lean ? `rotate(${leaf.lean} ${(leaf.box[0] + leaf.box[2]) * 500} ${(leaf.box[1] + leaf.box[3]) * 500}) ` : ''}translate(${leaf.box[0] * 1000} ${leaf.box[1] * 1000}) scale(${leaf.box[2] - leaf.box[0]} ${leaf.box[3] - leaf.box[1]})`}>
    <g transform={`${leaf.turn ? `rotate(${leaf.turn} 500 500) ` : ''}translate(${leaf.flip[0] ? 1000 : 0} ${leaf.flip[1] ? 1000 : 0}) scale(${leaf.flip[0] ? -1 : 1} ${leaf.flip[1] ? -1 : 1})`}>
      <text x="500" y="850" font-size="1000" text-anchor="middle">{leaf.char === null || isCustom(leaf.char) ? '' : leaf.char}</text>
    </g>
  </g>
{/snippet}

<span class="part-icon" use:watch aria-hidden="true">
  {#if url}
    <img src={url} alt="" draggable="false" />
  {:else}
    <svg viewBox={!drawn && fallbackOutline?.viewBox ? fallbackOutline.viewBox : '0 0 1000 1000'} fill="currentColor" focusable="false">
      {#if drawn}
        {#if drawn.cut}
          <defs><mask id={`${uid}-cut`}><rect width="1000" height="1000" fill="white" /><path d={drawn.cut} fill="black" /></mask></defs>
        {/if}
        <path d={drawn.d} mask={drawn.cut ? `url(#${uid}-cut)` : undefined} />
      {:else if fallbackOutline}
        <path d={fallbackOutline.d} />
      {:else}
        <defs>
          <mask id={`${uid}-fallback-cut`}>
            <rect width="1000" height="1000" fill="white" />
            <g fill="black">{#each fallback.filter(leaf => leaf.cut) as leaf}{@render glyph(leaf)}{/each}</g>
          </mask>
        </defs>
        <g mask={`url(#${uid}-fallback-cut)`}>
          {#each fallback.filter(leaf => !leaf.cut) as leaf}{@render glyph(leaf)}{/each}
        </g>
      {/if}
    </svg>
  {/if}
</span>

<style>
  .part-icon{display:block;width:1em;height:1em;pointer-events:none}
  svg,img{display:block;width:100%;height:100%;object-fit:contain}
</style>
