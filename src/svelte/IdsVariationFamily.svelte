<script>
  import { isSelector } from '../core/ids.js'
  import { exactRateForm } from '@han-compose/composer/rate-forms'
  import IdsPartIcon from './IdsPartIcon.svelte'
  import { codePoints } from '../core/variation.js'
  import { isoScript } from '../core/scripts.js'
  import { formSpelling, chooseVariation, readFormSpelling } from '../core/variation-families.js'
  const drawings = import('@han-compose/composer/rate-drawing')
  const silkParts = Promise.all([
    import('@han-compose/composer/src/silk-part.js'),
    import('@han-compose/composer/geometry'),
  ])
  /** @type {Map<string, string>} */
  const silkPathCache = new Map()
  /** Uniform-aspect 1000×1000 path for a 糹/糸 bottom variant in the active font style.
   * @param {typeof import('@han-compose/composer/src/silk-part.js')} silk
   * @param {typeof import('@han-compose/composer/geometry')} geom
   * @param {string} id @param {string} style */
  function silkPathFor(silk, geom, id, style) {
    const key = `${style}:${id}`
    const cached = silkPathCache.get(key)
    if (cached !== undefined) return cached
    const part = silk.silkBottomPart(id, style)
    const [x0, y0, x1, y1] = part.box
    const w = x1 - x0 || 1, h = y1 - y0 || 1
    const scale = Math.min(760 / w, 720 / h)
    const tw = w * scale, th = h * scale
    const target = [500 - tw / 2, 500 - th / 2, 500 + tw / 2, 500 + th / 2]
    const d = geom.svgPath([geom.placed(part, part.box, target, 0, '')])
    silkPathCache.set(key, d)
    return d
  }

  /** @type {{
   * adapter: import('../adapter/types.js').IdsAdapter,
   * part: import('../core/ids.js').Part | undefined,
   * t: import('./i18n.js').Translate,
   * family: import('../adapter/types.js').VariationFamily,
   * disabled?: boolean, menu?: boolean,
   * variationsHref?: ((entry: string) => string) | null,
   * onreplace: (part: import('../core/ids.js').Part) => void,
   * onpreview?: ((part: import('../core/ids.js').Part | null) => void) | undefined
   * }} */
  let { adapter, part, t, family, disabled = false, menu = false, variationsHref = null, onreplace, onpreview } = $props()
  const current = $derived(formSpelling(part))
  const knownHost = $derived(exactRateForm(family.forms[0]?.text)?.host)
  const original = $derived(family.subjects.length === 1 ? family.subjects[0] : knownHost && family.subjects.includes(knownHost) ? knownHost : null)
  const host = $derived(original ?? family.subjects[0] ?? current)
  const referenceMatch = $derived(/^(UCV|NUCV|IVD)\/([a-z0-9.-]+)$/i.exec(family.id))
  const reference = $derived(referenceMatch ? `${referenceMatch[1]} ${referenceMatch[2]}` : '')
  const referenceUcv = $derived(referenceMatch && /^(?:UCV|NUCV)$/i.test(referenceMatch[1]) ? referenceMatch[2] : '')
  const ucvEntry = $derived(family.ucv ?? (/\bUCV\s+([0-9]+[a-z]*)\b/i.exec(family.label ?? '')?.[1] ?? ''))
  const baseLabel = $derived((family.label ?? host).replace(/\s*·\s*UCV\s+[0-9]+[a-z]*\b/i, '').trim() || host)
  const occurrenceSuffix = $derived(family.occurrence && family.occurrence.count > 1 ? `${family.occurrence.index + 1}/${family.occurrence.count}` : '')
  const headingPrefix = $derived(reference || t('ids.variants.label', { part: baseLabel }))
  const heading = $derived([headingPrefix, !reference && ucvEntry ? `UCV ${ucvEntry}` : '', occurrenceSuffix].filter(Boolean).join(' · '))
  /** Spell out invisible selectors, including those inside a compound IDS. @param {string} text */
  const spelling = text => [...text].map(char => isSelector(char) ? ' ' + codePoints(char) + ' ' : char).join('').trim()
  const scriptNames = $derived.by(() => { try { return new Intl.DisplayNames([t.locale ?? 'en'], { type: 'script' }) } catch { return null } })
  /** A single character's script and code point, which tell look-alikes such as 㐅 and メ apart. @param {string} text */
  const caption = text => {
    if ([...text].length !== 1) return ''
    const script = isoScript(text)
    return [script && (scriptNames?.of(script) ?? script), codePoints(text)].filter(Boolean).join(' · ')
  }
  /** @param {string | null} id */
  const replacementFor = id => id === null && original && !family.occurrence ? readFormSpelling(part, original) : chooseVariation(part, family, id)
  /** @param {string | null} id */
  function choose(id) {
    if (disabled) return
    const replacement = replacementFor(id)
    if (replacement !== null) onreplace(replacement)
  }
  /** @param {string | null} id */
  function preview(id) {
    if (disabled || !onpreview) return
    const replacement = replacementFor(id)
    if (replacement !== null) onpreview(replacement)
  }
</script>

{#if host}
  <div class="rate-options" role="group" data-variation-family={family.id} aria-label={heading}>
    <div class="rate-heading">
      <span>
        {#if reference}
          {#if referenceUcv && variationsHref}<a class="rate-ucv" href={variationsHref(referenceUcv)} target="_blank" rel="noreferrer">{reference}</a>{:else}{reference}{/if}
        {:else}
          {headingPrefix}{#if ucvEntry}{' · '}{#if variationsHref}<a class="rate-ucv" href={variationsHref(ucvEntry)} target="_blank" rel="noreferrer">UCV {ucvEntry}</a>{:else}UCV {ucvEntry}{/if}{/if}{#if occurrenceSuffix}{' · '}{occurrenceSuffix}{/if}
        {/if}
      </span>
      {#if original && !family.forms.some(form => form.text === original)}
        <button type="button" class="rate-original" role={menu ? 'menuitemradio' : undefined}
          aria-checked={menu ? (family.occurrence ? family.occurrence.form === null : current === host) : undefined} aria-pressed={menu ? undefined : (family.occurrence ? family.occurrence.form === null : current === host)}
          {disabled} title={host} onclick={() => choose(null)}
          onpointerenter={() => preview(null)} onpointerleave={() => onpreview?.(null)}
          onfocus={() => preview(null)} onblur={() => onpreview?.(null)}>{host}</button>
      {/if}
    </div>
    <div class="rate-grid" class:three={family.occurrence && family.forms.length === 3} class:four={family.occurrence && (family.forms.length > 4 || family.occurrence.kind === 'gao')}>
      {#each family.forms as form (form.id)}
        {@const label = spelling(form.text) + (form.ucv ? ` · UCV ${form.ucv}` : '')}
        {@const note = form.outline || family.occurrence ? '' : caption(form.text)}
        <button type="button" data-form-id={form.id} data-rate-form={exactRateForm(form.text)?.id} role={menu ? 'menuitemradio' : undefined}
          aria-checked={menu ? (family.occurrence ? family.occurrence.form === form.id : current === form.text) : undefined} aria-pressed={menu ? undefined : (family.occurrence ? family.occurrence.form === form.id : current === form.text)}
          {disabled} title={note ? `${label} · ${note}` : label} aria-label={note ? `${label}, ${note}` : label} onclick={() => choose(form.id)}
          onpointerenter={() => preview(form.id)} onpointerleave={() => onpreview?.(null)}
          onfocus={() => preview(form.id)} onblur={() => onpreview?.(null)}>
          {#if family.occurrence?.kind === 'silk' || family.occurrence?.kind === 'xiao'}
            <svg viewBox="0 0 1000 1000" aria-hidden="true" focusable="false">
              {#await silkParts}
                {#if form.outline}<path d={form.outline.d} />{/if}
              {:then [silk, geom]}
                <path d={silkPathFor(silk, geom, form.id, adapter.fontStyle ?? 'sans')} />
              {/await}
            </svg>
          {:else if (adapter.icon && (form.glyph || ['yao', 'you', 'gao'].includes(family.occurrence?.kind ?? ''))) || ((family.occurrence?.kind === 'grass' || family.occurrence?.kind === 'zhe') && form.glyph)}
            <IdsPartIcon sequence={form.glyph ?? form.text} {adapter} fallbackOutline={form.outline ?? null} />
          {:else if form.outline}
            <svg viewBox={form.outline.viewBox ?? '0 0 1000 1000'} aria-hidden="true" focusable="false"><path d={form.outline.d} /></svg>
          {:else if exactRateForm(form.text)}
            <svg viewBox="0 0 1000 1000" aria-hidden="true" focusable="false">
              {#await drawings then module}<path d={module.rateDrawing(form.text, adapter.fontStyle ?? 'sans') ?? ''} />{/await}
            </svg>
          {:else}
            <IdsPartIcon sequence={form.text} {adapter} />
          {/if}
          {#if form.ucv}<span class="form-badge" aria-hidden="true">UCV</span>{/if}
          {#if note}<span class="form-caption" aria-hidden="true">{note}</span>{/if}
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .rate-options{display:grid;gap:4px;min-width:0}
  .rate-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--_muted);font-size:.8em}
  .rate-ucv{color:inherit;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 45%,transparent);text-underline-offset:2px}
  .rate-ucv:hover,.rate-ucv:focus-visible{color:var(--_accent);text-decoration-color:currentColor}
  button{font:inherit;color:var(--_ink);cursor:pointer;background:var(--_surface);border:1px solid var(--_line);border-radius:5px}
  button:is([aria-pressed="true"],[aria-checked="true"]){border-color:var(--_accent);color:var(--_accent)}
  button:focus-visible{outline:2px solid var(--_focus);outline-offset:1px}
  .rate-original{font-family:var(--_font);padding:1px 5px}
  .rate-grid{display:grid;grid-template-columns:repeat(2,54px);width:fit-content;gap:4px}
  .rate-grid.three{grid-template-columns:repeat(3,54px)}
  .rate-grid.four{grid-template-columns:repeat(4,54px)}
  .rate-grid:has(.form-badge){padding-top:4px}
  .rate-grid button{position:relative;display:flex;align-items:center;justify-content:center;width:54px;height:54px;aspect-ratio:1;font-size:42px;padding:4px;box-sizing:border-box}
  .rate-grid svg{width:42px;height:42px;fill:currentColor}
  .rate-grid:has(.form-caption){grid-template-columns:repeat(2,minmax(64px,auto));width:auto}
  .rate-grid button:has(.form-caption){width:auto;height:auto;aspect-ratio:auto;min-height:58px;flex-direction:column;gap:1px;padding:4px 6px}
  .form-badge{position:absolute;top:-6px;right:-4px;padding:1px 4px;border:1px solid color-mix(in srgb,var(--_accent) 55%,var(--_line));border-radius:999px;background:var(--_surface);font:600 8px/1.15 system-ui,sans-serif;letter-spacing:.03em;color:var(--_accent);pointer-events:none}
  .form-caption{color:var(--_muted);font:10px/1.2 ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-variant-numeric:tabular-nums;white-space:nowrap}
</style>
