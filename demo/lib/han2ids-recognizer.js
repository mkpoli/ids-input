// Main-thread client for the han2ids ONNX Web Worker.
// Loads lazily on first glyph image recognition; models default to `/ocr/models/` on the same origin.

/** @typedef {{ ids: string, confidence: number, variant: string, valid: boolean }} GlyphReading */

/** @type {Worker | null} */
let worker = null
let sequence = 0
/** @type {Map<number, { resolve: (readings: GlyphReading[]) => void, reject: (error: Error) => void, onProgress?: (fraction: number) => void }>} */
const pending = new Map()

function defaultModelBase() {
  const configured = import.meta.env?.VITE_HAN2IDS_MODELS_BASE || '/ocr/models/'
  const normalized = configured.endsWith('/') ? configured : `${configured}/`
  return new URL(normalized, location.href).href
}

function defaultOrtBase() {
  const base = import.meta.env?.BASE_URL || '/'
  const normalized = base.endsWith('/') ? `${base}ort/` : `${base}/ort/`
  return new URL(normalized, location.href).href
}

function start() {
  if (worker) return worker
  worker = new Worker(new URL('./han2ids-worker.js', import.meta.url), { type: 'module' })
  worker.onmessage = event => {
    const message = event.data || {}
    const item = pending.get(message.requestId)
    if (!item) return
    if (message.type === 'progress') {
      item.onProgress?.(message.fraction)
      return
    }
    pending.delete(message.requestId)
    if (message.type === 'result') item.resolve(message.readings)
    else if (message.type === 'error') item.reject(Object.assign(new Error(message.message), { name: message.name }))
  }
  worker.onerror = event => {
    for (const item of pending.values()) {
      item.reject(Object.assign(new Error('The browser model worker failed.'), { name: 'ModelLoadError' }))
    }
    pending.clear()
    worker?.terminate()
    worker = null
    event.preventDefault?.()
  }
  return worker
}

/**
 * Run han2ids ONNX beam search on a prepared 3 x 224 x 224 Float32Array tensor.
 * Note: transfers `input.buffer` to the Worker.
 * @param {Float32Array} input
 * @param {{ onProgress?: (fraction: number) => void, modelBase?: string, dialect?: string, topK?: number }} [options]
 * @returns {Promise<GlyphReading[]>}
 */
export function recognizeGlyph(input, { onProgress, modelBase, dialect, topK = 4 } = {}) {
  const active = start()
  const requestId = ++sequence
  const resolvedModelBase = modelBase
    ? new URL(modelBase.endsWith('/') ? modelBase : `${modelBase}/`, location.href).href
    : defaultModelBase()
  const resolvedOrtBase = defaultOrtBase()
  return new Promise((resolve, reject) => {
    pending.set(requestId, { resolve, reject, onProgress })
    active.postMessage(
      { type: 'recognize', requestId, input: input.buffer, modelBase: resolvedModelBase, ortBase: resolvedOrtBase, dialect, topK },
      [input.buffer],
    )
  })
}
