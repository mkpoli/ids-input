<script>
  // A description as text, with each component no code point names drawn where the adapter can draw it.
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

{#each pieces as piece}{@const shape = drawn.get(piece.text)}{#if shape !== undefined}<span class="written-part" role="img" aria-label={piece.text} title={piece.text}><span class="written-code">{piece.text}</span><span class="written-glyph"><IdsPartIcon sequence={shape} {adapter} /></span></span>{:else}{piece.text}{/if}{/each}

<style>
  .written-part{display:inline-block;width:1em;height:1em;vertical-align:-.12em;overflow:hidden;white-space:nowrap;line-height:1;letter-spacing:0}
  /* The code takes no room beside its glyph, and copied text keeps it. */
  .written-code{font-size:0}
  .written-glyph{display:inline-block;width:1em;height:1em;vertical-align:top;user-select:none;-webkit-user-select:none}
</style>
