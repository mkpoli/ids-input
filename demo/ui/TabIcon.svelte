<script>
  // A tab's composed drawing: the description drawn small in the tab's ink, its emoji in colour.
  // Until it arrives, or when the export cannot draw it, a muted empty frame stands in its place.
  // Initial and face-switch draws start at once so the queue can order every tab together; edits
  // to the sequence wait a short pause so typing asks for one drawing rather than each keystroke.
  import { untrack } from 'svelte'
  import { parse, write } from '../../src/core/index.js'
  import { drawingSvg } from '../../src/core/index.js'
  /**
   * @typedef {Parameters<typeof drawingSvg>[0]} Drawing
   * @type {{ sequence: string, draw: (sequence: string, options?: import('../lib/icons.js').IconDrawOptions) => Promise<Drawing | null>, delay?: number, priority?: number | (() => number) }}
   */
  let { sequence, draw, delay = 200, priority = 0 } = $props()
  const uid = $props.id()
  const read = $derived(parse(sequence, { open: true }))
  const source = $derived(!read.problem && read.tree !== null ? write(read.tree) : '')
  let drawing = $state.raw(/** @type {Drawing | null} */ (null))
  /** @type {string | undefined} */
  let lastSource
  /** @type {typeof draw | undefined} */
  let lastDraw

  $effect(() => {
    const text = source, ask = draw
    const debounce = lastSource !== undefined && ask === lastDraw && text !== lastSource ? delay : 0
    lastSource = text
    lastDraw = ask
    let live = true
    if (!text) { drawing = null; return }
    const controller = new AbortController()
    const getPriority = () => {
      const value = untrack(() => priority)
      return typeof value === 'function' ? value() : value
    }
    const run = () => ask(text, { signal: controller.signal, priority: getPriority }).then(found => {
      if (live) drawing = found && (found.d?.trim() || found.slots?.length || found.emoji?.length) ? found : null
    }, () => { if (live) drawing = null })
    const timer = debounce > 0 ? setTimeout(run, debounce) : (run(), 0)
    return () => { live = false; clearTimeout(timer); controller.abort() }
  })
</script>

{#if drawing}
  <span class="tab-glyph" aria-hidden="true">{@html drawingSvg(drawing, { ink: 'currentColor', placeholders: true, idPrefix: `${uid}-` })}</span>
{:else}
  <svg class="tab-empty" viewBox="0 0 1000 1000" aria-hidden="true" focusable="false"><rect x="150" y="150" width="700" height="700" rx="90" /></svg>
{/if}

<style>
  .tab-glyph{display:block;width:100%;height:100%}
  .tab-glyph :global(svg){display:block;width:100%;height:100%}
  .tab-empty{display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-opacity:.28;stroke-width:26;stroke-dasharray:0 58;stroke-linecap:round}
</style>
