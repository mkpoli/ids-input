<script>
  /** @type {{ label: string, value?: number, defaultValue?: number, hint?: string, error?: string, name?: string, disabled?: boolean,
   * min?: number, max?: number, step?: number | 'any', valueLabel?: import('svelte').Snippet,
   * onchange?: (event: Event) => void, oninput?: (event: Event) => void, onkeydown?: (event: KeyboardEvent) => void,
   * ondblclick?: (event: MouseEvent) => void }} */
  let { label, value = $bindable(), defaultValue, hint, error, name, disabled = false, min, max, step, valueLabel,
    onchange, oninput, onkeydown, ondblclick } = $props()
  const uid = $props.id()
  const id = `${uid}-range`
  const hintId = `${uid}-hint`
  const errorId = `${uid}-error`
  const describedby = $derived([hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined)
  /** @param {MouseEvent} event */
  function handleDblClick(event) {
    if (!disabled && defaultValue !== undefined && value !== defaultValue) {
      value = defaultValue
      oninput?.(event)
      onchange?.(event)
    }
    ondblclick?.(event)
  }
</script>

<div class="ui-field">
  <label class="ui-label value-label" for={id}><span class="value-name">{label}</span>{#if valueLabel}<span class="value-out" aria-hidden="true">{@render valueLabel()}</span>{/if}</label>
  <input {id} class="ui-range" type="range" bind:value {name} {disabled} {min} {max} {step}
    aria-invalid={error ? 'true' : undefined} aria-describedby={describedby} {onchange} {oninput} {onkeydown} ondblclick={handleDblClick} />
  {#if hint}<span class="ui-hint" id={hintId}>{hint}</span>{/if}
  {#if error}<span class="ui-error" id={errorId}>{error}</span>{/if}
</div>

<style>
  .value-label{display:flex;align-items:baseline;gap:var(--ui-space-2xs)}
  .value-out{margin-inline-start:auto}
</style>
