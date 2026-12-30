<script>
  import { parse, arity, customLength, isCustom, unfinishedCustom, unfinishedModifier } from '../core/ids.js'
  import { unalias } from '../core/aliases.js'
  import { replacementPrefix, replacementQuery } from '../core/replacement.js'
  import { replacementExpression, replacementInput } from '../core/replacement-expression.js'
  import { untrack } from 'svelte'
  import { tokens, tint } from './tokens.js'
  import { loadFallbackText } from './fallback-font.js'
  import { sequenceScopes } from './sequence-scopes.js'
  import { isNode, write } from '../core/ids.js'
  import { componentDrawing } from '@han-compose/composer/component-forms'
  import { bundledIvsForm } from '../core/forms.js'
  import { variationOf, variationSelector } from '../core/variation.js'
  import IdsAlternatives, { hasAlternatives } from './IdsAlternatives.svelte'
  import { createUnifiable } from './unifiable.svelte.js'
  /** @type {HTMLDivElement | null} */ let textRun = $state(null)
  /** @type {{left:number, right:number, inkLeft:number}[]} */ let bounds = $state([])
  // The width of the slots drawn after the text, so the field can scroll far enough to show them.
  // The width of the slots drawn after the text, so the input can reserve room for them.
  let drawnSlots = $state(0)
  $effect(() => {
    void editor.draft
    const run = textRun
    if (!run) return
    let frame = 0, alive = true
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!alive) return
        const origin = run.getBoundingClientRect().left
        const style = getComputedStyle(run)
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d')
        if (context) context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
        const spans = [...run.querySelectorAll('span')]
        bounds = spans.map(span => {
          const box = span.getBoundingClientRect()
          const character = [...(span.dataset.character ?? '')][0] ?? ''
          const metrics = context && arity(character) > 0 ? context.measureText(character) : null
          const inkLeft = metrics && Number.isFinite(metrics.actualBoundingBoxLeft)
            ? Math.max(0, -metrics.actualBoundingBoxLeft)
            : 0
          return {left: box.left - origin, right: box.right - origin, inkLeft}
        })
        drawnSlots = spans.filter(span => span.classList.contains('missing')).reduce((sum, span) => {
          const style = getComputedStyle(span)
          return sum + span.getBoundingClientRect().width + (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0)
        }, 0)
      })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(run)
    // A face switch changes the CSS font without necessarily changing the run's size.
    const fonts = new MutationObserver(measure)
    fonts.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-font'] })
    if (document.body && document.body !== document.documentElement) fonts.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-font'] })
    document.fonts.addEventListener('loadingdone', measure)
    void document.fonts.ready.then(() => { if (alive) measure() })
    measure()
    return () => {
      alive = false
      cancelAnimationFrame(frame)
      observer.disconnect()
      fonts.disconnect()
      document.fonts.removeEventListener('loadingdone', measure)
    }
  })
  let scroll = $state(0)
  let composing = $state(false)
  let metrics = $state('')
  // The sequence field of `editor`: the description as text, read as it is typed, ASCII operator
  // names (LR, ud) becoming operators. Enter calls `onenter`; a problem marks the field invalid.
  /** @type {{ editor: import('./editor.svelte.js').Editor, label?: boolean, placeholder?: string, variations?: boolean, variationsHref?: ((entry: string) => string) | null, onenter?: () => void }} */
  let { editor, label = true, placeholder = '⿰⿱匕失⿱コ疋', variations = true, variationsHref = null, onenter } = $props()
  const spans = $derived(tokens(editor.draft))
  const hasVariation = $derived(spans.some(token => variationSelector(token.text) !== null))
  const vsHeight = $derived(hasVariation ? 14 : 0)
  /** @param {import('./tokens.js').Token} token */
  const operatorToken = token => { const char = Array.from(token.text)[0]; return Boolean(char && arity(char)) }
  const scopes = $derived(sequenceScopes(spans, bounds))
  const paintedScopes = $derived(scopes.map(scope => {
    const segments = scope.segments.map(segment => ({
      ...segment,
      tinted: editor.isTinted(segment.path),
      hovered: editor.isHovered(segment.path),
      selected: editor.isSelected(segment.path)
    }))
    return {
      ...scope,
      tinted: editor.isTinted(scope.path),
      hovered: editor.isHovered(scope.path) || segments.some(segment => segment.hovered),
      selected: editor.isSelected(scope.path) || segments.some(segment => segment.selected),
      segments
    }
  }))
  const scopeHeight = $derived(scopes.length ? 12 + Math.max(...scopes.map(scope => scope.lane)) * 6 : 0)
  const t = $derived(editor.t)
  $effect(() => {
    const input = editor.draft, adapter = editor.adapter, disabled = editor.disabled
    if (!adapter || disabled) return
    const replacement = Boolean(replacementQuery(input) || replacementExpression(input))
    // A description with a stroke chain the parser cannot read may still name its character.
    const chain = !replacement && input.includes('#(') && Boolean(parse(input, { open: true }).problem)
    if (!replacement && !chain) return
    untrack(() => { if (replacement) editor.resolveInput(input); else editor.resolveChain(input) })
    return () => editor.cancelResolution()
  })
  /** @type {HTMLInputElement | null} */ let field = $state(null)
  // The field draws what is typed into it, including characters only the shards have.
  $effect(() => { loadFallbackText(editor.draft, field ? getComputedStyle(field).fontFamily : undefined) })
  $effect(() => {
    // Re-read computed padding when top/bottom strips appear or disappear: ResizeObserver does not
    // always fire synchronously for padding-only changes.
    void vsHeight
    void scopeHeight
    if (!field) return
    const element = field
    const measure = () => {
      const css = getComputedStyle(element)
      // The font stays on the stylesheet: copying the computed stack here would freeze the fallback
      // family the field had before its shards registered, and the painted text would keep boxes.
      metrics = `padding:${css.padding};letter-spacing:${css.letterSpacing};line-height:${css.lineHeight}`
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  })
  /** @type {HTMLDivElement | null} */ let paint = $state(null)
  $effect(() => {
    void editor.selectionVersion
    untrack(() => {
      const range = editor.selectionRange
      if (field && range) {
        // A programmatic selection after an edit (such as picking a form from the character card)
        // must not immediately re-open the card when Chromium fires its async `select` event.
        const chosen = editor.chosen, part = editor.picked
        announced = chosen && typeof part === 'string' && range.start !== range.end ? `${chosen.join('.')}\u0000${part}` : ''
        field.setSelectionRange(range.start, range.end)
      }
    })
  })
  function select() {
    if (composing || !field || document.activeElement !== field) return
    editor.selectText(field.selectionStart ?? 0, field.selectionEnd ?? 0)
    // Selected text shows what can stand in its place: a component in its character card, a
    // description in the panel under it.
    const spanned = field.selectionStart !== field.selectionEnd && editor.chosenInField
    const chosen = editor.chosen, part = editor.picked
    const at = chosen?.join('.')
    const span = spanned && typeof part === 'string' ? paint?.querySelector(`span[data-path="${at}"]`) : null
    // A component's card opens once per selection, so a card closed with Escape stays closed. From
    // the field itself: a description is selected (its parts' cards give way to the panel), or the
    // selection has left the component whose card it opened.
    const component = span ? `${at}\u0000${part}` : ''
    if (span && component !== announced) span.dispatchEvent(new CustomEvent('idscharacter', { bubbles: true }))
    else if (!span && (spanned || announced)) field.dispatchEvent(new CustomEvent('idscharacter', { bubbles: true, detail: { all: spanned } }))
    announced = component
    const next = spanned && isNode(part) ? `${at}\u0000${write(part)}` : ''
    if (next !== selection) dismissed = ''
    selection = next
  }
  /** The component whose card the selection last opened. */
  let announced = ''
  // The description chosen by selecting its text, and the one whose panel the reader closed.
  let selection = $state(''), dismissed = $state('')
  /** @type {HTMLDivElement | null} */ let panel = $state(null)
  const unifiable = createUnifiable(() => editor, () => variations)
  const panelOpen = $derived(Boolean(selection) && selection !== dismissed && editor.chosenInField && isNode(editor.picked) && hasAlternatives(editor, unifiable.entries.length))
  let panelTop = $state(0), panelLeft = $state(0)
  $effect(() => { if (editor.chosenInField) editor.alternatives.load() })
  function placePanel() {
    if (!panel || !field) return
    const marked = [...(paint?.querySelectorAll('span.selected') ?? [])].map(span => span.getBoundingClientRect())
    const box = field.getBoundingClientRect(), card = panel.getBoundingClientRect(), edge = 8, gap = 4
    const start = marked.length ? Math.max(box.left, Math.min(...marked.map(rect => rect.left))) : box.left
    panelLeft = Math.max(edge, Math.min(start, innerWidth - card.width - edge))
    panelTop = box.bottom + gap + card.height <= innerHeight - edge ? box.bottom + gap : Math.max(edge, box.top - gap - card.height)
  }
  $effect(() => {
    if (!panelOpen || !panel) return
    const element = panel
    element.showPopover()
    void editor.draft
    placePanel()
    const watch = new ResizeObserver(placePanel)
    watch.observe(element)
    addEventListener('resize', placePanel)
    addEventListener('scroll', placePanel, true)
    return () => {
      watch.disconnect()
      removeEventListener('resize', placePanel)
      removeEventListener('scroll', placePanel, true)
      if (element.isConnected && element.matches(':popover-open')) element.hidePopover()
    }
  })
  /** Close the panel for this description, leaving the reader in the field. */
  function dismiss() {
    dismissed = selection
    if (panel?.contains(document.activeElement)) field?.focus()
  }
  /** @param {FocusEvent} event */
  function leaveSelection(event) {
    const next = /** @type {Node | null} */ (event.relatedTarget)
    if (next && (panel?.contains(next) || next === field)) return
    selection = ''
  }
  /** @param {KeyboardEvent} event */
  function escapePanel(event) {
    if (!panelOpen || event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    dismiss()
  }
  // Expand a partial token, a crossing range or an operator alone to its whole part before the
  // browser replaces it.
  function expandSelection() {
    if (field) editor.selectText(field.selectionStart ?? 0, field.selectionEnd ?? 0)
    const chosen = editor.chosen
    const range = chosen && spans.find(token => token.path.length === chosen.length && token.path.every((n, i) => n === chosen[i]))
    if (field && field.selectionStart !== field.selectionEnd && range) field.setSelectionRange(range.start, range.end)
  }
  /** @param {string} text */
  function replaceText(text) {
    if (field && (replacementInput(field.value) || replacementExpression(field.value))) return false
    if (!field || !text || parse(unalias(text), { open: true }).problem) return false
    if (field.selectionStart === field.selectionEnd) {
      const offset = field.selectionStart ?? 0
      // A modifier is typed as text too, up to its closing bracket: the digits of ⿿[45] are no parts.
      const before = editor.draft.slice(0, offset)
      if (unfinishedModifier(before + text) || (text === ']' && unfinishedModifier(before))) return false
      // A custom component is typed as text until its closing mark: &, C, D, P are no parts of
      // their own. Once closed it goes in as one part, as if pasted whole.
      const opened = unfinishedCustom(editor.draft.slice(0, offset))
      if (opened >= 0 && [...text].length === 1) {
        const written = editor.draft.slice(opened, offset) + text
        if (customLength(written) !== written.length) return false
        field.value = editor.draft.slice(0, opened) + editor.draft.slice(offset)
        field.setSelectionRange(opened, opened)
        editor.edit(field)
        if (replaceText(written)) return true
        field.value = editor.draft.slice(0, opened) + written + editor.draft.slice(opened)
        field.setSelectionRange(opened + written.length, opened + written.length)
        editor.edit(field)
        return true
      }
      if (text === '&' || text === '{' || (text === '(' && editor.draft[offset - 1] === '#')) return false
      const inserted = unalias(text)
      const candidate = unalias(editor.draft.slice(0, offset) + text + editor.draft.slice(offset))
      if (parse(editor.draft, {open:true}).problem || (!arity(inserted) && !parse(candidate, {open:true}).problem)) return false
      editor.selectText(offset, offset)
      if (arity(inserted)) editor.operator(inserted)
      else editor.take(text, undefined, { literal: true })
      field.value = editor.draft
      const range = editor.selectionRange
      if (range) field.setSelectionRange(range.start, range.end)
      return true
    }
    expandSelection()
    if (editor.chosen === null) return false
    const start = field.selectionStart ?? 0
    if (!editor.take(text, undefined, { literal: true })) return false
    field.value = editor.draft
    const end = Math.min(field.value.length, start + unalias(text).length)
    editor.selectText(end, end)
    field.setSelectionRange(end, end)
    return true
  }
  /** @param {ClipboardEvent} event */
  function paste(event) {
    if (replaceText(event.clipboardData?.getData('text/plain') ?? '')) event.preventDefault()
    else expandSelection()
  }
  /** @type {{start: number, end: number} | null} */ let compositionRange = null
  function startComposition() {
    expandSelection()
    compositionRange = field ? {start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0} : null
    composing = true
  }
  /** @param {CompositionEvent} event */
  function endComposition(event) {
    composing = false
    if (field && compositionRange && event.data) {
      const composed = field.value, caret = field.selectionStart ?? composed.length
      field.value = editor.draft
      field.setSelectionRange(compositionRange.start, compositionRange.end)
      if (!replaceText(event.data)) { field.value = composed; field.setSelectionRange(caret, caret); edit() }
    } else edit()
    compositionRange = null
  }
  /** @param {InputEvent} event */
  function beforeInput(event) {
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
      event.preventDefault()
      if (event.inputType === 'historyUndo') editor.undo(); else editor.redo()
      return
    }
    if (event.isComposing) return
    // Replacement expressions are entered as ordinary text until all three operands are present.
    if (field && (replacementInput(field.value) || replacementExpression(field.value)
      || (event.inputType.startsWith('insert') && replacementInput(field.value.slice(0, field.selectionStart ?? 0) + (event.data ?? '') + field.value.slice(field.selectionEnd ?? 0)))
      || (/^\s*r$/i.test(field.value) && /^p$/i.test(event.data ?? '')))) return
    if (event.data && event.inputType.startsWith('insert') && replaceText(event.data)) { event.preventDefault(); return }
    expandSelection()
    if (!event.isComposing && event.inputType.startsWith('delete') && field && field.selectionStart !== field.selectionEnd && editor.chosen !== null) {
      event.preventDefault()
      editor.empty(editor.chosen)
    }
  }
  /** @param {PointerEvent} event */
  function hover(event) {
    const elements = paint?.querySelectorAll('span') ?? []
    const index = [...elements].findIndex(element => {
      const box = element.getBoundingClientRect()
      const top = element.hasAttribute('data-vs') ? box.top - vsHeight : box.top
      return event.clientX >= box.left && event.clientX < box.right && event.clientY >= top && event.clientY < box.bottom
    })
    editor.hover(spans[index]?.path ?? null)
  }
  /** @param {Event} [event] */
  const edit = event => { if (!/** @type {InputEvent | undefined} */ (event)?.isComposing && field) { editor.edit(field); select() } }
</script>

<label class="ids-field">
  {#if label}<span class="ids-title">{t('ids.label')}</span>{/if}
  <div class="sequence-wrap" class:composing style:--scope-height={`${scopeHeight}px`} style:--vs-height={`${vsHeight}px`}>
    <div class="sequence-paint" bind:this={paint} style={metrics} aria-hidden="true"><div class="sequence-viewport"><div class="sequence-run" bind:this={textRun} style:transform={`translateX(${-scroll}px)`}>{#if spans.length}{#each spans as token}{@const vs = variationSelector(token.text)}{@const spelling = variationOf(token.text)}{@const glyph = bundledIvsForm(spelling) === spelling && componentDrawing(spelling, editor.adapter.fontStyle)}<span class:bundled={Boolean(glyph)} data-marks={glyph && token.text !== spelling ? token.text.slice(spelling.length) : undefined} data-character={token.text || '◌'} data-path={token.path.join('.')} data-vs={vs?.tag} class:missing={!token.text} class:custom={isCustom(token.text)} class:varied={Boolean(vs)} class:tinted={editor.isTinted(token.path)} class:hovered={editor.isHovered(token.path)} class:selected={editor.isSelected(token.path)} style:--tint={tint(token.path, operatorToken(token))}>{#if glyph}<i>{token.text}</i><svg viewBox="0 0 1000 1000" fill="currentColor"><path d={glyph.d} /></svg>{:else}{token.text || '◌'}{/if}</span>{/each}{:else}{editor.draft}{/if}{#if paintedScopes.length}<svg class="sequence-scopes" width="100%" height={scopeHeight} aria-hidden="true">{#each paintedScopes as scope}<g data-path={scope.path.join('.')}><path class="scope-lead" class:scope-tinted={scope.tinted} class:scope-hovered={scope.hovered} class:scope-selected={scope.selected} style:--tint={tint(scope.path, true)} data-path={scope.path.join('.')} d={scope.lead}/>{#each scope.segments as segment}<path class="scope-segment" class:scope-missing={segment.missing} class:scope-tinted={segment.tinted} class:scope-hovered={segment.hovered} class:scope-selected={segment.selected} style:--tint={tint(segment.path)} data-path={segment.path.join('.')} d={segment.d}/>{/each}</g>{/each}</svg>{/if}</div></div></div>
  <input bind:this={field} value={editor.draft} style:padding-right={`calc(10px + ${drawnSlots + 8}px)`} disabled={editor.disabled} lang="ja" spellcheck="false" autocomplete="off"
    aria-label={label ? undefined : t('ids.label')} {placeholder} aria-invalid={Boolean(editor.problem)}
    onselect={select} onkeyup={select} onclick={select} onbeforeinput={beforeInput} onpaste={paste} onpointermove={hover} onpointerleave={() => editor.hover(null)} onscroll={() => scroll = field?.scrollLeft ?? 0} oninput={edit} oncompositionstart={startComposition} oncompositionend={endComposition} onblur={() => editor.settle()} onfocusout={leaveSelection}
    onkeydown={event => { escapePanel(event); if (event.defaultPrevented) return; if (!event.isComposing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) editor.redo(); else editor.undo(); return } if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); onenter?.() } }} />
  </div>
</label>
{#if panelOpen}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="ids-selection-panel" popover="manual" role="dialog" tabindex="-1" aria-label={t('ids.swaps.label', { part: editor.sequenceAt(editor.chosen ?? []) })}
    bind:this={panel} style:top={`${panelTop}px`} style:left={`${panelLeft}px`} onfocusout={leaveSelection} onkeydown={escapePanel}>
    <div class="ids-selection-head">
      <span class="ids-selection-title">{t('ids.swaps.label', { part: editor.sequenceAt(editor.chosen ?? []) })}</span>
      <button type="button" class="ids-selection-close" aria-label={t('ids.swaps.close')} title={t('ids.swaps.close')} onclick={dismiss}>×</button>
    </div>
    <IdsAlternatives {editor} {variations} {variationsHref} onchoose={() => field?.focus()} onspent={() => panel?.querySelector('button')?.focus()} />
  </div>
{/if}

<style>
  .ids-field{
    --_ink:var(--ids-ink,light-dark(#1c1c22,#ececf2));--_ink-soft:var(--ids-ink-soft,light-dark(#44444c,#c6c6ce));
    --_muted:var(--ids-muted,light-dark(#686874,#9d9daa));--_line:var(--ids-line,light-dark(#e1e1e8,#2e2e36));
    --_control-border:var(--ids-control-border,light-dark(#8a8a96,#6f6f7e));
    --_line-strong:var(--ids-line-strong,light-dark(#c2c2cc,#4a4a55));--_surface:var(--ids-surface,light-dark(#fff,#1b1b20));
    --_surface-subtle:var(--ids-surface-subtle,light-dark(#f6f6f9,#16161a));--_surface-selected:var(--ids-surface-selected,light-dark(#eeeef3,#26262d));
    --_accent:var(--ids-accent,light-dark(#2944c7,#8ea8ff));--_accent-light:var(--ids-accent-light,light-dark(#e9edfd,#232c4c));
    --_focus:var(--ids-focus,light-dark(#2944c7,#8ea8ff));--_fault:var(--ids-fault,light-dark(#b42318,#ff8a80));
    --_font:var(--ids-font,"IDS Numbered","IDS Strokes","IDS Seal","IDS Parts","IDS Tangut","IDS New Korean","IDS Shuishu","IDS Jurchen","IDS Operators","Noto Sans CJK JP","Noto Sans JP","Hiragino Sans","Yu Gothic","Microsoft YaHei","PingFang SC",var(--ids-glyph-fallback, var(--fallback-font, "IDS Fallback")),sans-serif);
    display:flex;flex-direction:column;gap:4px;min-width:0;color:var(--_ink)}
  .ids-title{font-size:11px;color:var(--_muted)}
  .ids-selection-panel{position:fixed;inset:auto;margin:0;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;width:max-content;min-width:min(200px,calc(100vw - 16px));
    max-width:min(420px,calc(100vw - 16px));max-height:min(52vh,420px);padding:10px;border:1px solid var(--ids-line,light-dark(#e1e1e8,#2e2e36));border-radius:12px;
    background:var(--ids-surface,light-dark(#fff,#1b1b20));color:var(--ids-ink,light-dark(#1c1c22,#ececf2));
    box-shadow:0 12px 32px -8px rgb(16 16 24 / .28),0 2px 8px rgb(16 16 24 / .12);overflow:auto;overscroll-behavior:contain}
  .ids-selection-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
  .ids-selection-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:11px system-ui,var(--ids-font,sans-serif),sans-serif;color:var(--ids-muted,light-dark(#686874,#9d9daa))}
  .ids-selection-close{flex:none;display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:none;color:var(--ids-muted,light-dark(#686874,#9d9daa));font:16px/1 system-ui;cursor:pointer}
  .ids-selection-close:hover{background:var(--ids-surface-subtle,light-dark(#f6f6f9,#16161a));color:var(--ids-ink,light-dark(#1c1c22,#ececf2))}
  .ids-selection-close:focus-visible{outline:2px solid var(--ids-focus,light-dark(#2944c7,#8ea8ff));outline-offset:1px}
  @media (pointer: coarse){ .ids-selection-close{width:44px;height:44px;font-size:20px} }
  .sequence-wrap{position:relative;min-width:0}
  .sequence-paint{position:absolute;inset:1px;padding:6px 10px;overflow:hidden;pointer-events:none;border-radius:7px;font:22px var(--_font);white-space:pre}
  /* Measure the original text so the drawn form follows the input caret. */
  .bundled{position:relative}
  .bundled i{font:inherit;opacity:0}
  .bundled svg{position:absolute;left:0;top:50%;transform:translateY(-50%);width:100%;height:1em}
  .bundled[data-marks] svg{width:1em}
  .bundled[data-marks]::before{content:attr(data-marks);position:absolute;left:1em}
  /* A character carrying a variation selector shows which selector it uses above the glyph,
     keeping its horizontal advance identical to the input beneath. Placed before `.tinted` so
     layer tints and hover/selection highlights override the subtle default wash. */
  .sequence-paint span.varied{position:relative;background:color-mix(in oklab,var(--_accent) 11%,transparent);border-radius:3px}
  .sequence-paint span.varied::after{content:attr(data-vs);position:absolute;left:50%;bottom:calc(100% - 2px);transform:translateX(-50%);padding:0 2px;border-radius:3px;
    background:var(--_accent-light);color:var(--_accent);border:1px solid color-mix(in oklab,var(--_accent) 35%,transparent);
    font:600 8.5px/1.15 system-ui,-apple-system,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none}
  .sequence-paint span.tinted{color:color-mix(in oklab,var(--_ink) 76%,var(--tint));background:color-mix(in oklab,var(--tint) 12%,transparent)}
  /* A part no code point names is written by its code: marked, so it does not read as loose punctuation. */
  .sequence-paint span.custom{border-radius:4px;background-image:linear-gradient(color-mix(in oklab,var(--_ink) 13%,transparent) 0 0)}
  .sequence-paint span:first-child:where(:not(.custom)){border-radius:3px 0 0 3px}
  .sequence-paint span:last-of-type:where(:not(.custom)){border-radius:0 3px 3px 0}
  .sequence-paint span:only-of-type:where(:not(.custom)){border-radius:3px}
  input{position:relative;box-sizing:border-box;width:100%;caret-color:var(--_ink);-webkit-text-fill-color:transparent;min-width:0;font:inherit;font-size:22px;line-height:1.5;padding:calc(6px + var(--vs-height,0px)) 10px calc(6px + var(--scope-height,0px)) 10px;font-family:var(--_font);color:inherit;
    border:1px solid var(--_control-border);border-radius:8px;background:transparent}
  input::placeholder{-webkit-text-fill-color:var(--_muted);color:color-mix(in srgb,var(--_muted) 70%,transparent)}
  input:focus-visible{outline:2px solid var(--_focus);outline-offset:1px}
  input[aria-invalid="true"]{border-color:var(--_fault)}
  .sequence-viewport{overflow:hidden;padding-top:var(--vs-height,0px);margin-top:calc(-1 * var(--vs-height,0px));padding-bottom:var(--scope-height,0px);margin-bottom:calc(-1 * var(--scope-height,0px))}
  .sequence-run{position:relative;width:max-content;min-width:0}
  .sequence-scopes{position:absolute;top:100%;left:0;overflow:visible;fill:none}
  .sequence-scopes path{stroke:var(--_muted);stroke-width:1;stroke-linecap:round;stroke-linejoin:round}
  .sequence-scopes path.scope-tinted{stroke:color-mix(in oklab,var(--tint) 55%,var(--_ink-soft))}
  .sequence-scopes path.scope-hovered,.sequence-scopes path.scope-selected{stroke:var(--_accent);stroke-width:1.6}
  .sequence-scopes path.scope-segment.scope-hovered,.sequence-scopes path.scope-segment.scope-selected{stroke-width:2}
  /* A missing operand keeps the warning colour whatever is chosen or hovered around it. */
  .sequence-scopes path.scope-missing{stroke:var(--_fault)}
  .sequence-scopes path.scope-missing.scope-hovered,.sequence-scopes path.scope-missing.scope-selected{stroke:var(--_fault);stroke-width:2}
  .composing .sequence-paint{visibility:hidden}
  .composing input{-webkit-text-fill-color:var(--_ink)}
  @media (forced-colors: active){
    .sequence-paint{visibility:hidden}
    .sequence-scopes{visibility:visible}
    .sequence-paint span.varied::after{visibility:visible;background:Canvas;color:Highlight;border-color:Highlight}
    .sequence-scopes path,.sequence-scopes path.scope-tinted{stroke:CanvasText;stroke-width:1.5}
    .sequence-scopes path.scope-hovered,.sequence-scopes path.scope-selected{stroke:Highlight;stroke-width:2}
    input{-webkit-text-fill-color:CanvasText}
  }
  .sequence-paint span.missing{color:var(--_fault);font-size:.95em;margin-inline:.08em}
  .sequence-paint span.selected.missing{background:color-mix(in oklab,var(--_fault) 16%,transparent)}
  .sequence-paint span.hovered{box-shadow:inset 0 -3px var(--_accent);border-radius:3px}
  .sequence-paint span.hovered.tinted{background-color:color-mix(in oklab,var(--tint) 40%,transparent)}
  .sequence-paint span.hovered + span.hovered{border-start-start-radius:0;border-end-start-radius:0}
  .sequence-paint span.hovered:has(+ span.hovered){border-start-end-radius:0;border-end-end-radius:0}
  .sequence-paint span.selected{background:color-mix(in oklab,var(--_accent) 22%,transparent);box-shadow:inset 0 -2px var(--_accent)}
  .sequence-paint span.selected + span.selected{border-start-start-radius:0;border-end-start-radius:0}
  .sequence-paint span.selected:has(+ span.selected){border-start-end-radius:0;border-end-end-radius:0}
</style>
