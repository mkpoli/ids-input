<script>
  // The character editor of the Typeset page: the IDS input, starting from the character or the
  // description clicked in the passage, with its drawing in the passage's face beside it.
  import { IdsInput } from '../../src/svelte/index.js'
  import { drawingSvg } from '../../src/core/index.js'
  import { workshopAdapter } from '../lib/workshop-adapter.js'
  import { drawIn } from '../lib/typeset/font.js'

  /** @type {{ piece: { text: string, description: boolean }, face: import('../lib/typeset/faces.js').Face, messages?: Record<string, string>, locale: string, onuse: (sequence: string) => void }} */
  let { piece, face, messages, locale, onuse } = $props()

  const adapter = sharedAdapter()
  let value = $state(piece.description ? piece.text : '')

  /** The face's drawing of the sequence being written, a moment after it last changed. */
  let svg = $state('')
  let wanted = ''
  /** @type {AbortController | null} */
  let asking = null
  /** @param {string} sequence */
  function draw(sequence) {
    if (!sequence || /[⬚◌]/u.test(sequence) || sequence === wanted) return
    wanted = sequence
    asking?.abort()
    const controller = asking = new AbortController()
    setTimeout(() => {
      if (controller.signal.aborted) return
      drawIn(face, sequence, { signal: controller.signal }).then(drawing => {
        if (controller.signal.aborted || drawing.missing?.length) return
        svg = drawingSvg(drawing, { background: null, ink: 'currentColor', padding: 40, size: 160, placeholders: false })
      }, () => {})
    }, 200)
  }
  $effect(() => draw(value || piece.text))
  /** The sequence the editor opened with: used unchanged, an encoded character stays itself. */
  let opened = ''
  $effect(() => { if (!opened && value) opened = value })
  /** @param {string} sequence */
  const use = sequence => onuse(!piece.description && sequence === opened ? piece.text : sequence)
  $effect(() => () => asking?.abort())
</script>

<script module>
  /** @type {ReturnType<typeof workshopAdapter> | null} */
  let shared = null
  /** One adapter for every editor the page opens: its tables are fetched once. */
  const sharedAdapter = () => shared ??= workshopAdapter()
</script>

<IdsInput {adapter} char={piece.description ? undefined : piece.text} bind:value {messages} {locale} recentKey="ids-input.typeset.recentParts" onuse={use}>
  {#snippet preview()}
    <div class="drawn" aria-hidden="true">{@html svg}</div>
  {/snippet}
</IdsInput>

<style>
  .drawn{inline-size:120px;block-size:120px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-lg);color:var(--ui-color-ink);background:var(--ui-color-surface-raised, var(--ui-color-surface))}
  .drawn :global(svg){display:block;inline-size:100%;block-size:100%}
</style>
