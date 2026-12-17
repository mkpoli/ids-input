<script>
  // Side-by-side cross-script assimilation comparison (楷化對照) and per-face stroke-style toggle
  // (同序列換筆畫風格) for the current IDS.
  import { styleRenditions } from '@han-compose/composer/source'
  import { assimilationVariants } from '../../src/core/index.js'
  import FaceSample from './FaceSample.svelte'

  /** @typedef {Parameters<typeof import('../../src/core/index.js').drawingSvg>[0]} Drawing */
  /** @type {{ sequence: string, fontStyle?: string, rendition?: 'matched' | 'native', onrendition?: (mode: 'matched' | 'native') => void, draw: (((sequence: string) => Promise<Drawing | null>) & { cancel?: () => void }) | null, t: (key: string, params?: Record<string, string | number>) => string, onpick: (sequence: string) => void }} */
  let { sequence, fontStyle = 'sans', rendition = 'matched', onrendition, draw = null, t, onpick } = $props()

  const uid = $props.id()
  const variants = $derived(assimilationVariants(sequence))
  const renditions = $derived(styleRenditions(sequence, fontStyle))
</script>

{#if variants.length > 1 || renditions.length > 1}
  <section class="assimilation-strip" data-assimilation-strip aria-labelledby="{uid}-title">
    <div class="strip-head">
      <h3 id="{uid}-title">{t('app.assimilation.title')}</h3>
      {#if renditions.length > 1 && onrendition}
        <div class="rendition-switch" role="group" data-rendition-switch aria-label={t('app.assimilation.title')}>
          {#each renditions as mode (mode)}
            <button type="button" aria-pressed={rendition === mode} onclick={() => onrendition(mode)}>
              {t(mode === 'matched' ? 'app.rendition.matched' : 'app.rendition.native')}
            </button>
          {/each}
        </div>
      {/if}
    </div>
    {#if variants.length > 1}
      <div class="strip-grid">
        {#each variants as item (item.sequence)}
          <button type="button" class="strip-card" aria-pressed={item.current} title={item.sequence}
            onclick={() => { if (!item.current) onpick(item.sequence) }}>
            <span class="strip-glyph">
              {#if draw}
                <FaceSample sequence={item.sequence} {draw} delay={80}>
                  {#snippet fallback()}<span class="strip-fallback">{item.sequence}</span>{/snippet}
                </FaceSample>
              {:else}
                <span class="strip-fallback">{item.sequence}</span>
              {/if}
            </span>
            <span class="strip-seq">{item.sequence}</span>
          </button>
        {/each}
      </div>
    {/if}
  </section>
{/if}

<style>
  .assimilation-strip{display:flex;flex-direction:column;gap:6px;min-width:0}
  .strip-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
  h3{margin:0;color:var(--ui-color-ink-muted);font-size:var(--ui-text-xs);font-weight:var(--ui-weight-semibold);letter-spacing:.03em}
  .rendition-switch{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-sm);background:var(--ui-color-surface-sunken)}
  .rendition-switch button{padding:2px 7px;border:0;border-radius:calc(var(--ui-radius-sm) - 2px);background:transparent;color:var(--ui-color-ink-muted);font:inherit;font-size:var(--ui-text-2xs);cursor:pointer;white-space:nowrap}
  .rendition-switch button:hover:not([aria-pressed="true"]){color:var(--ui-color-ink)}
  .rendition-switch button[aria-pressed="true"]{background:var(--ui-color-surface);color:var(--ui-color-accent);font-weight:var(--ui-weight-semibold);box-shadow:var(--ui-shadow-1)}
  .rendition-switch button:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
  .strip-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:6px}
  .strip-card{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;padding:6px 4px;border:1px solid var(--ui-color-border);border-radius:var(--ui-radius-md);background:var(--ui-color-surface);color:var(--ui-color-ink);font:inherit;cursor:pointer}
  .strip-card:hover:not([aria-pressed="true"]){background:var(--ui-color-surface-hover)}
  .strip-card[aria-pressed="true"]{border-color:var(--ui-color-accent);background:var(--ui-color-accent-soft);color:var(--ui-color-accent);cursor:default}
  .strip-card:focus-visible{outline:2px solid var(--ui-color-focus);outline-offset:1px}
  .strip-glyph{display:grid;place-items:center;width:48px;height:48px;overflow:hidden;color:var(--ui-color-ink)}
  .strip-card[aria-pressed="true"] .strip-glyph{color:var(--ui-color-accent)}
  .strip-glyph :global(.sample){width:48px;height:48px}
  .strip-fallback{font-family:var(--cjk);font-size:14px;line-height:1.1;color:var(--ui-color-ink-muted);text-align:center;word-break:break-all}
  .strip-seq{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--cjk);font-size:var(--ui-text-2xs);color:var(--ui-color-ink-muted)}
  .strip-card[aria-pressed="true"] .strip-seq{color:var(--ui-color-accent)}
</style>
