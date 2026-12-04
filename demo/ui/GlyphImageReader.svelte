<script>
  // Inline glyph image reader for the From tab (powered by han2ids int8 ONNX in a Web Worker).
  // Paste, drop or choose a Mincho/Song glyph image, refine the auto-cut box, and the recognized
  // IDS is sent to `onread` so the From tree decomposes it right below.
  import { onDestroy } from 'svelte'
  import { MIN_CUT, analyseInk, clamp, clampCrop, cropForMargin, isImageFile, makeModelInput } from '../lib/han2ids-image.js'
  import Icon from './Icon.svelte'

  const READ_DELAY = 280
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

  /**
   * @typedef {import('../lib/han2ids-image.js').CropBox} CropBox
   * @typedef {import('../lib/han2ids-recognizer.js').GlyphReading} GlyphReading
   */
  /** @type {{ disabled?: boolean, t: (key: string, params?: Record<string, string | number>) => string, onread?: (ids: string) => void, onclose?: () => void }} */
  let { disabled = false, t, onread, onclose } = $props()

  let fileInput = $state(/** @type {HTMLInputElement | null} */ (null))
  let glyphImage = $state(/** @type {HTMLImageElement | null} */ (null))
  let imageWrap = $state(/** @type {HTMLDivElement | null} */ (null))
  let cropBoxEl = $state(/** @type {HTMLDivElement | null} */ (null))

  let imageUrl = $state('')
  let natural = $state({ width: 0, height: 0 })
  /** @type {CropBox} */
  let crop = $state({ x: 0, y: 0, w: 1, h: 1 })
  /** @type {CropBox | null} */
  let inkBox = $state(null)
  let transparent = $state(false)
  let inkLight = $state(false)
  let margin = $state(2)

  let busy = $state(false)
  let loadingModel = $state(false)
  let modelLoaded = $state(false)
  let progress = $state(0)
  /** @type {GlyphReading | null} */
  let reading = $state(null)
  /** @type {string | null} */
  let errorKey = $state(null)
  let dragOver = $state(false)
  let cropping = $state(false)
  let live = $state('')

  let requestSeq = 0
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let readTimer
  let running = false
  let queued = false
  /** @type {Promise<typeof import('../lib/han2ids-recognizer.js')> | null} */
  let recognizer = null

  /** @type {{ mode: string, startX: number, startY: number, crop: CropBox, moved: boolean, target: Element, pointerId: number } | null} */
  let drag = null

  onDestroy(() => {
    clearTimeout(readTimer)
    requestSeq += 1
    if (imageUrl) URL.revokeObjectURL(imageUrl)
  })

  function loadRecognizer() {
    recognizer ??= import('../lib/han2ids-recognizer.js')
    return recognizer
  }

  /** Load an image File into the crop stage and run auto-cut + recognition. @param {File} file */
  export async function loadFile(file) {
    if (disabled) return
    if (!isImageFile(file)) {
      errorKey = 'app.fromImage.errorType'
      return
    }
    requestSeq += 1
    clearTimeout(readTimer)
    busy = false
    errorKey = null
    reading = null

    const url = URL.createObjectURL(file)
    const probe = new Image()
    probe.src = url
    try {
      await probe.decode()
    } catch {
      URL.revokeObjectURL(url)
      errorKey = 'app.fromImage.errorOpen'
      return
    }

    if (imageUrl) URL.revokeObjectURL(imageUrl)
    imageUrl = url
    natural = { width: probe.naturalWidth, height: probe.naturalHeight }

    const analysis = analyseInk(probe)
    inkBox = analysis.inkBox
    transparent = analysis.transparent
    inkLight = analysis.inkLight
    crop = cropForMargin(inkBox, natural.width, natural.height, margin)
    scheduleRead(80)
  }

  /** @param {Event} event */
  function chooseChange(event) {
    const input = /** @type {HTMLInputElement} */ (event.currentTarget)
    const file = input.files?.[0]
    input.value = ''
    if (file) void loadFile(file)
  }

  /** @param {ClipboardEvent} event */
  function windowPaste(event) {
    if (disabled || event.defaultPrevented || !event.clipboardData) return
    const item = [...event.clipboardData.items].find(entry => entry.type.startsWith('image/'))
    const file = item ? item.getAsFile() : [...event.clipboardData.files].find(isImageFile)
    if (!file || !isImageFile(file)) return
    event.preventDefault()
    void loadFile(file)
  }

  /** @param {DragEvent} event */
  function stageDragOver(event) {
    if (disabled || !event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    dragOver = true
  }

  /** @param {DragEvent} event */
  function stageDragLeave(event) {
    if (!event.currentTarget.contains(/** @type {Node | null} */ (event.relatedTarget))) dragOver = false
  }

  /** @param {DragEvent} event */
  function stageDrop(event) {
    dragOver = false
    if (disabled) return
    const file = [...(event.dataTransfer?.files ?? [])].find(isImageFile)
    if (!file) return
    event.preventDefault()
    event.stopPropagation()
    void loadFile(file)
  }

  /** @param {CropBox} next @param {number} [delay] */
  function setCrop(next, delay = READ_DELAY) {
    crop = clampCrop(next)
    scheduleRead(delay)
  }

  function applyAutoCut() {
    if (!natural.width) return
    if (glyphImage && glyphImage.complete && glyphImage.naturalWidth) {
      const analysis = analyseInk(glyphImage)
      inkBox = analysis.inkBox
      transparent = analysis.transparent
      inkLight = analysis.inkLight
    }
    setCrop(cropForMargin(inkBox, natural.width, natural.height, margin), 0)
  }

  function applyFullImage() {
    if (!natural.width) return
    setCrop({ x: 0, y: 0, w: 1, h: 1 }, 0)
  }

  /** @param {Event} event */
  function marginInput(event) {
    margin = Number(/** @type {HTMLInputElement} */ (event.currentTarget).value)
    if (natural.width) setCrop(cropForMargin(inkBox, natural.width, natural.height, margin))
  }

  /** @param {PointerEvent} event */
  function startDrag(event) {
    if (event.button !== 0 || !natural.width || !imageWrap) return
    const targetEl = /** @type {HTMLElement} */ (event.target)
    const handle = targetEl.closest('[data-handle]')
    const rect = imageWrap.getBoundingClientRect()
    if (!rect.width || !rect.height) return

    drag = {
      mode: handle?.getAttribute('data-handle') || 'move',
      startX: (event.clientX - rect.left) / rect.width,
      startY: (event.clientY - rect.top) / rect.height,
      crop: { ...crop },
      moved: false,
      target: handle ?? /** @type {Element} */ (cropBoxEl),
      pointerId: event.pointerId,
    }
    drag.target.setPointerCapture?.(event.pointerId)
    cropping = true
    cropBoxEl?.focus({ preventScroll: true })
    clearTimeout(readTimer)
    event.preventDefault()
  }

  /** @param {PointerEvent} event */
  function moveDrag(event) {
    if (!drag || !imageWrap) return
    const rect = imageWrap.getBoundingClientRect()
    if (!rect.width || !rect.height) return

    const x = clamp((event.clientX - rect.left) / rect.width, 0, 1)
    const y = clamp((event.clientY - rect.top) / rect.height, 0, 1)
    const dx = x - drag.startX
    const dy = y - drag.startY
    const start = drag.crop
    /** @type {CropBox} */
    let next = { ...start }

    if (drag.mode === 'move') {
      next.x = clamp(start.x + dx, 0, 1 - start.w)
      next.y = clamp(start.y + dy, 0, 1 - start.h)
    } else {
      let left = start.x
      let top = start.y
      let right = start.x + start.w
      let bottom = start.y + start.h
      if (drag.mode.includes('w')) left = clamp(x, 0, right - MIN_CUT)
      if (drag.mode.includes('e')) right = clamp(x, left + MIN_CUT, 1)
      if (drag.mode.includes('n')) top = clamp(y, 0, bottom - MIN_CUT)
      if (drag.mode.includes('s')) bottom = clamp(y, top + MIN_CUT, 1)
      next = { x: left, y: top, w: right - left, h: bottom - top }
    }

    crop = next
    drag.moved = true
    event.preventDefault()
  }

  function endDrag() {
    if (!drag) return
    const { target, pointerId, moved } = drag
    target.releasePointerCapture?.(pointerId)
    drag = null
    cropping = false
    if (moved) scheduleRead()
  }

  /** @param {KeyboardEvent} event */
  function cropKey(event) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    const step = event.shiftKey ? 0.02 : 0.005
    const next = { ...crop }
    if (event.shiftKey) {
      if (event.key === 'ArrowLeft') next.w = Math.max(MIN_CUT, next.w - step)
      if (event.key === 'ArrowRight') next.w = Math.min(1 - next.x, next.w + step)
      if (event.key === 'ArrowUp') next.h = Math.max(MIN_CUT, next.h - step)
      if (event.key === 'ArrowDown') next.h = Math.min(1 - next.y, next.h + step)
    } else {
      if (event.key === 'ArrowLeft') next.x = Math.max(0, next.x - step)
      if (event.key === 'ArrowRight') next.x = Math.min(1 - next.w, next.x + step)
      if (event.key === 'ArrowUp') next.y = Math.max(0, next.y - step)
      if (event.key === 'ArrowDown') next.y = Math.min(1 - next.h, next.y + step)
    }
    event.preventDefault()
    setCrop(next)
  }

  function scheduleRead(delay = READ_DELAY) {
    clearTimeout(readTimer)
    if (!natural.width) return
    readTimer = setTimeout(() => { void readNow() }, delay)
  }

  async function readNow() {
    if (!natural.width || !glyphImage || !glyphImage.naturalWidth) return
    if (running) {
      queued = true
      return
    }
    running = true
    const request = ++requestSeq
    busy = true
    errorKey = null

    /** @type {Float32Array} */
    let input
    try {
      input = makeModelInput(glyphImage, crop, { transparent, inkLight })
    } catch {
      running = false
      busy = false
      errorKey = 'app.fromImage.errorRead'
      return
    }

    const firstLoad = !modelLoaded
    if (firstLoad) {
      loadingModel = true
      progress = 0
    }

    try {
      const { recognizeGlyph } = await loadRecognizer()
      const readings = await recognizeGlyph(input, {
        onProgress(fraction) {
          if (request !== requestSeq || !firstLoad || !loadingModel) return
          progress = Math.max(progress, Math.round(clamp(fraction, 0, 1) * 100))
        },
      })
      if (request !== requestSeq) return
      modelLoaded = true
      loadingModel = false
      busy = false
      const best = readings[0]
      if (!best?.ids) {
        errorKey = 'app.fromImage.errorRead'
        return
      }
      reading = best
      live = `${best.ids} ${(best.confidence * 100).toFixed(1)}%`
      onread?.(best.ids)
    } catch (error) {
      if (request !== requestSeq) return
      loadingModel = false
      busy = false
      const isModelError = (/** @type {Error | null} */ (error))?.name === 'ModelLoadError' || !modelLoaded
      errorKey = isModelError ? 'app.fromImage.errorModel' : 'app.fromImage.errorRead'
    } finally {
      running = false
      if (queued) {
        queued = false
        void readNow()
      }
    }
  }
</script>

<svelte:window onpaste={windowPaste} onpointermove={moveDrag} onpointerup={endDrag} onpointercancel={endDrag} />

<section class="glyph-reader" class:over={dragOver} aria-label={t('app.fromImage.title')} aria-busy={busy}
  ondragover={stageDragOver} ondragleave={stageDragLeave} ondrop={stageDrop}>
  <div class="reader-head">
    <span class="reader-title">{t('app.fromImage.title')}</span>
    <span class="reader-scope">{t('app.fromImage.scope')}</span>
    <button type="button" class="reader-close" title={t('app.close')} aria-label={t('app.close')} onclick={() => onclose?.()}>
      <Icon name="close" size={14} />
    </button>
  </div>

  {#if !imageUrl}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="reader-empty" onclick={event => { if (!(/** @type {HTMLElement} */ (event.target)).closest('button')) fileInput?.click() }}>
      <p class="reader-hint">{t('app.fromImage.dropHint')}</p>
      <button type="button" class="reader-choose" {disabled} onclick={() => fileInput?.click()}>
        <Icon name="image" size={15} />
        <span>{t('app.fromImage.choose')}</span>
      </button>
    </div>
  {:else}
    <div class="reader-stage">
      <div class="image-wrap" class:cropping bind:this={imageWrap}
        style:--image-bg={transparent && inkLight ? '#000' : '#fff'}
        style:--cut-x="{crop.x * 100}%" style:--cut-y="{crop.y * 100}%"
        style:--cut-w="{crop.w * 100}%" style:--cut-h="{crop.h * 100}%">
        <img bind:this={glyphImage} src={imageUrl} alt={t('app.fromImage.alt')} draggable="false" />
        <div class="crop-shade" aria-hidden="true">
          <span class="shade-top"></span>
          <span class="shade-left"></span>
          <span class="shade-right"></span>
          <span class="shade-bottom"></span>
        </div>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div class="crop-box" bind:this={cropBoxEl} tabindex="0" role="group"
          aria-label={t('app.fromImage.cropRegion')}
          onpointerdown={startDrag} onkeydown={cropKey}>
          <span class="crop-line" aria-hidden="true"></span>
          {#each HANDLES as handle (handle)}
            <span class="crop-handle" data-handle={handle} aria-hidden="true"></span>
          {/each}
        </div>
      </div>
    </div>

    <div class="reader-controls">
      <label class="margin-field">
        <span class="margin-label">{t('app.fromImage.margin')}</span>
        <input type="range" min="0" max="20" step="1" value={margin} oninput={marginInput} />
        <output class="margin-value">{margin}%</output>
      </label>
      <div class="reader-actions">
        <button type="button" class="reader-btn" onclick={applyAutoCut}>{t('app.fromImage.autoCut')}</button>
        <button type="button" class="reader-btn" onclick={applyFullImage}>{t('app.fromImage.full')}</button>
        <button type="button" class="reader-btn" onclick={() => fileInput?.click()}>{t('app.fromImage.replace')}</button>
        <button type="button" class="reader-btn primary" disabled={busy} onclick={() => { clearTimeout(readTimer); void readNow() }}>{t('app.fromImage.read')}</button>
      </div>
    </div>
  {/if}

  {#if loadingModel}
    <div class="reader-progress">
      <div class="progress-row">
        <span>{t('app.fromImage.loading')}</span>
        <span class="progress-pct">{progress}%</span>
      </div>
      <div class="progress-track" aria-hidden="true"><span class="progress-fill" style:width="{progress}%"></span></div>
    </div>
  {:else if busy}
    <p class="reader-status" role="status">{t('app.fromImage.reading')}</p>
  {:else if errorKey}
    <p class="reader-status fault" role="alert">{t(errorKey)}</p>
  {:else if reading}
    <div class="reader-meta">
      <span class="reader-chip">{t('app.fromImage.confidence', { value: (reading.confidence * 100).toFixed(1) })}</span>
      <span class="reader-chip" class:accent={reading.valid} class:fault={!reading.valid}>
        {t(reading.valid ? 'app.fromImage.valid' : 'app.fromImage.invalid')}
      </span>
    </div>
  {/if}

  <p class="sr-only" role="status" aria-live="polite">{live}</p>
  <input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onchange={chooseChange} />
</section>

<style>
  .glyph-reader{display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid var(--ui-color-border,var(--ids-line));
    border-radius:var(--ui-radius-lg,10px);background:var(--ui-color-surface-sunken,var(--ids-surface-subtle))}
  .glyph-reader.over{outline:2px dashed var(--ui-color-accent,var(--ids-accent));outline-offset:2px}
  .reader-head{display:flex;align-items:center;gap:6px;min-width:0}
  .reader-title{font-size:12px;font-weight:600;color:var(--ui-color-ink,var(--ids-ink))}
  .reader-scope{font-size:11px;color:var(--ui-color-ink-muted,var(--ids-muted));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .reader-close{margin-inline-start:auto;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;
    border:0;border-radius:6px;background:transparent;color:var(--ui-color-ink-muted,var(--ids-muted));cursor:pointer}
  .reader-close:hover{background:var(--ui-color-surface,var(--ids-surface));color:var(--ui-color-ink,var(--ids-ink))}

  .reader-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 10px;
    border:1px dashed var(--ui-color-border-strong,var(--ids-line-strong));border-radius:8px;
    background:var(--ui-color-surface,var(--ids-surface));text-align:center;cursor:pointer}
  .reader-hint{margin:0;font-size:12px;color:var(--ui-color-ink-muted,var(--ids-muted))}
  .reader-choose{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;font-size:12.5px;font-weight:500;
    border:1px solid var(--ui-color-accent,var(--ids-accent));border-radius:7px;
    background:var(--ui-color-accent,var(--ids-accent));color:var(--ui-color-on-accent,#fff);cursor:pointer}
  .reader-choose:hover{filter:brightness(1.06)}

  .reader-stage{display:flex;justify-content:center;padding:6px;border-radius:8px;
    background:var(--ui-color-surface,var(--ids-surface));border:1px solid var(--ui-color-border,var(--ids-line));overflow:hidden}
  .image-wrap{position:relative;display:inline-block;max-width:100%;max-height:144px;line-height:0;
    background:var(--image-bg,#fff);user-select:none;touch-action:none}
  .image-wrap img{display:block;max-width:100%;max-height:144px;width:auto;height:auto;pointer-events:none}
  .crop-shade{position:absolute;inset:0;pointer-events:none}
  .crop-shade span{position:absolute;background:rgb(15 16 20 / .44)}
  .shade-top{left:0;right:0;top:0;height:var(--cut-y)}
  .shade-bottom{left:0;right:0;bottom:0;top:calc(var(--cut-y) + var(--cut-h))}
  .shade-left{left:0;top:var(--cut-y);width:var(--cut-x);height:var(--cut-h)}
  .shade-right{right:0;top:var(--cut-y);left:calc(var(--cut-x) + var(--cut-w));height:var(--cut-h)}
  .crop-box{position:absolute;left:var(--cut-x);top:var(--cut-y);width:var(--cut-w);height:var(--cut-h);
    cursor:move;outline:none}
  .crop-line{position:absolute;inset:0;border:1.5px solid var(--ui-color-accent,#2944c7);
    box-shadow:inset 0 0 0 1px rgb(255 255 255 / .75)}
  .crop-box:focus-visible .crop-line{box-shadow:0 0 0 2px var(--ui-color-focus,#2944c7),inset 0 0 0 1px #fff}
  .image-wrap.cropping .crop-line{border-width:2px}
  .crop-handle{position:absolute;width:10px;height:10px;border-radius:2px;background:#fff;
    border:1.5px solid var(--ui-color-accent,#2944c7);transform:translate(-50%,-50%)}
  .crop-handle[data-handle="nw"]{left:0;top:0;cursor:nwse-resize}
  .crop-handle[data-handle="n"]{left:50%;top:0;cursor:ns-resize}
  .crop-handle[data-handle="ne"]{left:100%;top:0;cursor:nesw-resize}
  .crop-handle[data-handle="e"]{left:100%;top:50%;cursor:ew-resize}
  .crop-handle[data-handle="se"]{left:100%;top:100%;cursor:nwse-resize}
  .crop-handle[data-handle="s"]{left:50%;top:100%;cursor:ns-resize}
  .crop-handle[data-handle="sw"]{left:0;top:100%;cursor:nesw-resize}
  .crop-handle[data-handle="w"]{left:0;top:50%;cursor:ew-resize}

  .reader-controls{display:flex;flex-direction:column;gap:6px}
  .margin-field{display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--ui-color-ink-muted,var(--ids-muted))}
  .margin-label{flex:none}
  .margin-field input[type="range"]{flex:1;min-width:0;accent-color:var(--ui-color-accent,#2944c7);border:0;background:transparent;padding:0}
  .margin-value{flex:none;min-width:3ch;text-align:right;font-variant-numeric:tabular-nums;color:var(--ui-color-ink,var(--ids-ink))}
  .reader-actions{display:flex;flex-wrap:wrap;gap:4px}
  .reader-btn{padding:3px 8px;font-size:11.5px;border:1px solid var(--ui-color-border,var(--ids-line));border-radius:6px;
    background:var(--ui-color-surface,var(--ids-surface));color:var(--ui-color-ink,var(--ids-ink));cursor:pointer}
  .reader-btn:hover:not(:disabled){border-color:var(--ui-color-accent,var(--ids-accent))}
  .reader-btn:disabled{opacity:.55;cursor:default}
  .reader-btn.primary{margin-inline-start:auto;background:var(--ui-color-accent,var(--ids-accent));
    border-color:var(--ui-color-accent,var(--ids-accent));color:var(--ui-color-on-accent,#fff)}

  .reader-progress{display:flex;flex-direction:column;gap:4px}
  .progress-row{display:flex;justify-content:space-between;font-size:11.5px;color:var(--ui-color-ink-muted,var(--ids-muted))}
  .progress-pct{font-variant-numeric:tabular-nums;color:var(--ui-color-ink,var(--ids-ink))}
  .progress-track{height:5px;border-radius:999px;background:var(--ui-color-border,var(--ids-line));overflow:hidden}
  .progress-fill{display:block;height:100%;background:var(--ui-color-accent,var(--ids-accent));transition:width .12s ease}

  .reader-status{margin:0;font-size:11.5px;color:var(--ui-color-ink-muted,var(--ids-muted))}
  .reader-status.fault{color:var(--ui-color-danger,var(--ids-fault))}
  .reader-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
  .reader-chip{padding:1px 7px;border-radius:999px;font-size:11px;font-variant-numeric:tabular-nums;
    border:1px solid var(--ui-color-border,var(--ids-line));background:var(--ui-color-surface,var(--ids-surface));
    color:var(--ui-color-ink-muted,var(--ids-muted))}
  .reader-chip.accent{border-color:color-mix(in oklab,var(--ui-color-accent,#2944c7) 40%,transparent);
    background:var(--ui-color-accent-soft,var(--ids-accent-light));color:var(--ui-color-accent,#2944c7)}
  .reader-chip.fault{border-color:color-mix(in oklab,var(--ui-color-danger,#b42318) 40%,transparent);
    color:var(--ui-color-danger,var(--ids-fault))}
  .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;margin:0}
  @media (prefers-reduced-motion:reduce){.progress-fill{transition:none}}
</style>
