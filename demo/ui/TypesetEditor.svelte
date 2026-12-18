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
  /** Draws `sequence`, and shows nothing for one that is unfinished or cannot be drawn. @param {string} sequence */
  function draw(sequence) {
    if (sequence === wanted) return
    wanted = sequence
    asking?.abort()
    svg = ''
    if (!sequence || /[⬚◌]/u.test(sequence)) return
    const controller = asking = new AbortController()
    setTimeout(() => {
      if (controller.signal.aborted) return
      drawIn(face, sequence, { signal: controller.signal }).then(drawing => {
        if (controller.signal.aborted) return
        if (!drawing.missing?.length) svg = drawingSvg(drawing, { background: null, ink: 'currentColor', padding: 40, size: 160, placeholders: false })
      }, () => {
        // A failed drawing is asked for again the next time the sequence is written.
        if (wanted === sequence) wanted = ''
      })
    }, 200)
  }
  $effect(() => draw(value || piece.text))
  /** An encoded character used as one of its own descriptions stays itself. @param {string} sequence */
  async function use(sequence) {
    if (piece.description) return onuse(sequence)
    const own = await adapter.structure(piece.text).catch(() => null)
    onuse(own?.some(entry => entry.text === sequence) ? piece.text : sequence)
  }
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
