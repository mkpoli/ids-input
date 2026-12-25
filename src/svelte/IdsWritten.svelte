<script module>
  // The text a glyph shows while it is composed would put a line break in copied text.
  if (typeof document !== 'undefined') document.addEventListener('copy', () => {
    const { classList } = document.documentElement
    classList.add('ids-copying')
    setTimeout(() => classList.remove('ids-copying'))
  })
</script>

<script>
  // A description as text. Each component no code point names stands on a grey tile: its glyph, where the
  // adapter can draw it, then its code as a small label.
  import { untrack } from 'svelte'
  import { drawsWhole, writtenPieces } from '../core/written-pieces.js'
  import IdsPartIcon from './IdsPartIcon.svelte'

  /** `sequence` is the description `text` quotes or is cut from; `hint` is each component's tooltip in place of its code.
   * @type {{ text: string, adapter: import('../adapter/types.js').IdsAdapter, sequence?: string, hint?: string }} */
  let { text, adapter, sequence, hint } = $props()
  const pieces = $derived(writtenPieces(text, sequence))
  /** What draws each component, by the component. */
  let drawn = $state.raw(/** @type {Map<string, string>} */ (new Map()))

  $effect(() => {
    const customs = [...new Set(pieces.filter(piece => piece.custom).map(piece => piece.text))], { icon, drawable } = adapter
    if (untrack(() => drawn.size)) drawn = new Map()
    if (!customs.length || !icon || !drawable) return
    const controller = new AbortController(), { signal } = controller
    // A component whose answer fails shows its code alone.
    Promise.all(customs.map(custom => drawable(custom, { signal }).then(answer => drawsWhole(answer) ? answer.text : null, () => null))).then(found => {
      if (!signal.aborted) drawn = new Map(customs.flatMap((custom, i) => found[i] === null ? [] : [/** @type {[string, string]} */ ([custom, found[i]])]))
    })
    return () => controller.abort()
  })
</script>

{#each pieces as piece}{#if piece.custom}{@const shape = drawn.get(piece.text)}<span class="written-part" class:long={piece.text.length > 14} title={hint ?? piece.text}>{#if shape !== undefined}<span class="written-glyph" aria-hidden="true"><IdsPartIcon sequence={shape} {adapter} /></span>{/if}<span class="written-code">{#if piece.text[0] === '&'}<span class="written-mark">&amp;</span>{piece.text.slice(1, -1)}<span class="written-mark">;</span>{:else}{piece.text}{/if}</span></span>{:else}{piece.text}{/if}{/each}

<style>
  .written-part{--ink:var(--ids-ink,light-dark(#1c1c22,#ececf2));--surface:var(--ids-surface,light-dark(#fff,#1b1b20));margin:0 .1em;padding:.08em .2em;border-radius:.25em;background:color-mix(in oklab,var(--ink) 9%,var(--surface));font-family:var(--ids-ui-font,system-ui),var(--_font,var(--ids-font,sans-serif));letter-spacing:0;white-space:nowrap}
  .written-part.long{white-space:inherit;overflow-wrap:anywhere;-webkit-box-decoration-break:clone;box-decoration-break:clone}
  .written-glyph{display:inline-block;width:1em;height:1em;margin-right:.18em;vertical-align:-.12em;overflow:hidden;line-height:1;color:var(--ink);user-select:none;-webkit-user-select:none}
  .written-code{padding:0 .3em;border-radius:.25em;background:var(--surface);font-size:var(--ids-written-code,max(9px,.55em));font-weight:500;color:color-mix(in oklab,var(--ink) 78%,var(--surface));vertical-align:.06em}
  /* The marks around an entity's name stay out of sight, and copied text keeps them. */
  .written-mark{font-size:0}
  :global(:root.ids-copying) .written-glyph :global(text){display:none}
</style>
