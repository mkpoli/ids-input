<script>
  // Inline glyph image reader for the From tab (powered by han2ids int8 ONNX in a Web Worker).
  // Paste, drop or choose a Mincho/Song glyph image, refine the auto-cut box, and the recognized
  // IDS is sent to `onread` so the From tree decomposes it right below.
  import { onDestroy } from 'svelte'
  import { MIN_CUT, analyseInk, clamp, clampCrop, cropForMargin, isImageFile, makeModelInput } from '../lib/han2ids-image.js'
  import Icon from './Icon.svelte'
  import RangeField from './controls/RangeField.svelte'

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

  function marginChanged() {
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

<section class="ui-card glyph-reader" data-variant="sunken" data-padding="sm" class:over={dragOver}
  aria-label={t('app.fromImage.title')} aria-busy={busy}
  ondragover={stageDragOver} ondragleave={stageDragLeave} ondrop={stageDrop}>
  <div class="reader-head">
    <span class="reader-title">{t('app.fromImage.title')}</span>
    <span class="ui-chip">{t('app.fromImage.scope')}</span>
    <button type="button" class="ui-button reader-close" data-variant="quiet" data-size="xs"
      title={t('app.close')} aria-label={t('app.close')} onclick={() => onclose?.()}>
      <Icon name="close" size={14} />
    </button>
  </div>

  {#if !imageUrl}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="ui-empty reader-empty" onclick={event => { if (!(/** @type {HTMLElement} */ (event.target)).closest('button')) fileInput?.click() }}>
      <p class="ui-hint reader-hint">{t('app.fromImage.dropHint')}</p>
      <button type="button" class="ui-button" data-variant="primary" data-size="sm" {disabled} onclick={() => fileInput?.click()}>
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
      <RangeField label={t('app.fromImage.margin')} bind:value={margin} min={0} max={20} step={1} oninput={marginChanged}>
        {#snippet valueLabel()}<span class="margin-value">{margin}%</span>{/snippet}
      </RangeField>
      <div class="reader-actions">
        <button type="button" class="ui-button" data-size="sm" onclick={applyAutoCut}>{t('app.fromImage.autoCut')}</button>
        <button type="button" class="ui-button" data-size="sm" data-variant="quiet" onclick={applyFullImage}>{t('app.fromImage.full')}</button>
        <button type="button" class="ui-button" data-size="sm" data-variant="quiet" onclick={() => fileInput?.click()}>{t('app.fromImage.replace')}</button>
        <button type="button" class="ui-button reader-read" data-variant="primary" data-size="sm"
          disabled={busy} aria-busy={busy ? 'true' : undefined}
          onclick={() => { clearTimeout(readTimer); void readNow() }}>{t('app.fromImage.read')}</button>
      </div>
    </div>
  {/if}

  {#if loadingModel}
    <div class="reader-progress">
      <div class="progress-row">
        <span class="ui-label">{t('app.fromImage.loading')}</span>
        <span class="margin-value">{progress}%</span>
      </div>
      <div class="ui-progress" style:--ui-progress="{progress}%" aria-hidden="true"></div>
    </div>
  {:else if busy}
    <div class="reader-status" role="status">
      <span class="ui-spinner" aria-hidden="true"></span>
      <span class="ui-hint">{t('app.fromImage.reading')}</span>
    </div>
  {:else if errorKey}
    <p class="ui-error" role="alert">{t(errorKey)}</p>
  {:else if reading}
    <div class="reader-meta">
      <span class="ui-chip">{t('app.fromImage.confidence', { value: (reading.confidence * 100).toFixed(1) })}</span>
      <span class="ui-chip" data-variant={reading.valid ? 'accent' : 'danger'}>
        {t(reading.valid ? 'app.fromImage.valid' : 'app.fromImage.invalid')}
      </span>
    </div>
  {/if}

  <p class="ui-visually-hidden" role="status" aria-live="polite">{live}</p>
  <input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onchange={chooseChange} />
</section>

<style>
  .glyph-reader{gap:var(--ui-space-sm)}
  .glyph-reader.over{outline:2px dashed var(--ui-color-accent);outline-offset:2px}
  .reader-head{display:flex;align-items:center;gap:var(--ui-space-xs);min-width:0}
  .reader-title{font-size:var(--ui-text-xs);font-weight:var(--ui-weight-semibold);color:var(--ui-color-ink)}
  .reader-close{margin-inline-start:auto;padding-inline:var(--ui-space-2xs)}

  .reader-empty{padding:var(--ui-space-lg) var(--ui-space-md);border:1px dashed var(--ui-color-border-strong);
    border-radius:var(--ui-radius-md);background:var(--ui-color-surface);cursor:pointer}
  .reader-hint{margin:0}

  .reader-stage{display:flex;justify-content:center;padding:var(--ui-space-xs);border-radius:var(--ui-radius-md);
    background:var(--ui-color-surface);border:1px solid var(--ui-color-border);overflow:hidden}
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
  .crop-line{position:absolute;inset:0;border:1.5px solid var(--ui-color-accent);
    box-shadow:inset 0 0 0 1px rgb(255 255 255 / .75)}
  .crop-box:focus-visible .crop-line{box-shadow:0 0 0 2px var(--ui-color-focus),inset 0 0 0 1px #fff}
  .image-wrap.cropping .crop-line{border-width:2px}
  .crop-handle{position:absolute;width:10px;height:10px;border-radius:2px;background:#fff;
    border:1.5px solid var(--ui-color-accent);transform:translate(-50%,-50%)}
  .crop-handle[data-handle="nw"]{left:0;top:0;cursor:nwse-resize}
  .crop-handle[data-handle="n"]{left:50%;top:0;cursor:ns-resize}
  .crop-handle[data-handle="ne"]{left:100%;top:0;cursor:nesw-resize}
  .crop-handle[data-handle="e"]{left:100%;top:50%;cursor:ew-resize}
  .crop-handle[data-handle="se"]{left:100%;top:100%;cursor:nwse-resize}
  .crop-handle[data-handle="s"]{left:50%;top:100%;cursor:ns-resize}
  .crop-handle[data-handle="sw"]{left:0;top:100%;cursor:nesw-resize}
  .crop-handle[data-handle="w"]{left:0;top:50%;cursor:ew-resize}

  .reader-controls{display:flex;flex-direction:column;gap:var(--ui-space-xs)}
  .margin-value{font-size:var(--ui-text-xs);font-variant-numeric:tabular-nums;color:var(--ui-color-ink)}
  .reader-actions{display:flex;flex-wrap:wrap;align-items:center;gap:var(--ui-space-2xs)}
  .reader-read{margin-inline-start:auto}

  .reader-progress{display:flex;flex-direction:column;gap:var(--ui-space-2xs)}
  .progress-row{display:flex;align-items:baseline;justify-content:space-between;gap:var(--ui-space-xs)}
  .reader-status{display:flex;align-items:center;gap:var(--ui-space-xs)}
  .reader-meta{display:flex;flex-wrap:wrap;align-items:center;gap:var(--ui-space-xs)}
</style>
