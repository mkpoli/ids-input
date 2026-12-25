<script>
  // A description as text. Each component no code point names is underlined with dots, its code small
  // after its glyph, and the glyph shows where the adapter can draw it.
  import { untrack } from 'svelte'
  import { drawsWhole, writtenPieces } from '../core/written-pieces.js'
  import IdsPartIcon from './IdsPartIcon.svelte'

  /** @type {{ text: string, adapter: import('../adapter/types.js').IdsAdapter }} */
  let { text, adapter } = $props()
  const pieces = $derived(writtenPieces(text))
  /** What draws each component, by the component. */
  let drawn = $state.raw(/** @type {Map<string, string>} */ (new Map()))

  $effect(() => {
    const customs = [...new Set(pieces.filter(piece => piece.custom).map(piece => piece.text))], { icon, drawable } = adapter
    if (untrack(() => drawn.size)) drawn = new Map()
    if (!customs.length || !icon || !drawable) return
    const controller = new AbortController(), { signal } = controller
    // A component whose answer fails stays as text.
    Promise.all(customs.map(custom => drawable(custom, { signal }).then(answer => drawsWhole(answer) ? answer.text : null, () => null))).then(found => {
      if (!signal.aborted) drawn = new Map(customs.flatMap((custom, i) => found[i] === null ? [] : [/** @type {[string, string]} */ ([custom, found[i]])]))
    })
    return () => controller.abort()
  })
</script>

{#each pieces as piece}{#if piece.custom}{@const shape = drawn.get(piece.text)}<span class="written-part" class:long={piece.text.length > 14} title={piece.text}>{#if shape !== undefined}<span class="written-glyph" aria-hidden="true"><IdsPartIcon sequence={shape} {adapter} /></span>{/if}<span class="written-code">{piece.text}</span></span>{:else}{piece.text}{/if}{/each}

<style>
  /* Marked as the Shape view marks a coded component's cell. */
  .written-part{margin:0 .1em;border-bottom:max(1px,.1em) dotted color-mix(in oklab,var(--ids-accent,light-dark(#2944c7,#8ea8ff)) 70%,transparent);font-family:var(--ids-ui-font,system-ui),var(--_font,var(--ids-font,sans-serif));letter-spacing:0;white-space:nowrap}
  .written-part.long{white-space:normal;overflow-wrap:anywhere}
  .written-glyph{display:inline-block;width:1em;height:1em;margin-right:.15em;vertical-align:-.12em;overflow:hidden;line-height:1;user-select:none;-webkit-user-select:none}
  .written-code{font-size:var(--ids-written-code,max(9px,.55em));font-weight:500;color:var(--ids-muted,light-dark(#686874,#9d9daa))}
</style>
