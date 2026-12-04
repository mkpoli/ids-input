// Web Worker running the han2ids int8 ONNX encoder/decoder via ONNX Runtime Web.
// Models are fetched lazily on first recognition from `modelBase` (default `/ocr/models/`).
import * as ort from 'onnxruntime-web/wasm'

const MAX_LEN = 48
const BOS = 1
const EOS = 2
/** @type {Record<string, number>} */
const ARITY = {
  '⿰': 2, '⿱': 2, '⿲': 3, '⿳': 3, '⿴': 2, '⿵': 2, '⿶': 2, '⿷': 2,
  '⿸': 2, '⿹': 2, '⿺': 2, '⿻': 2, '⿼': 2, '⿽': 2, '㇯': 2,
  '⿾': 1, '⿿': 1, '〾': 1,
}

class ModelLoadError extends Error {
  /** @param {string} message @param {ErrorOptions} [options] */
  constructor(message, options) {
    super(message, options)
    this.name = 'ModelLoadError'
  }
}

class InferenceError extends Error {
  /** @param {string} message @param {ErrorOptions} [options] */
  constructor(message, options) {
    super(message, options)
    this.name = 'InferenceError'
  }
}

/** @typedef {{ encoder: import('onnxruntime-web').InferenceSession, decoder: import('onnxruntime-web').InferenceSession, itos: string[], opIds: Set<number> }} LoadedModel */

/** @type {Map<string, Promise<LoadedModel>>} */
const models = new Map()

/**
 * @param {string} target
 * @param {((fraction: number) => void) | undefined} onProgress
 * @param {number} start
 * @param {number} span
 */
async function fetchProgress(target, onProgress, start, span) {
  const response = await fetch(target)
  if (!response.ok) throw new ModelLoadError(`HTTP ${response.status}`)
  const total = Number(response.headers.get('content-length')) || 0
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer())
    onProgress?.(start + span)
    return bytes
  }
  const reader = response.body.getReader()
  /** @type {Uint8Array[]} */
  const chunks = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.length
    if (total) onProgress?.(start + span * (loaded / total))
  }
  const bytes = new Uint8Array(loaded)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  onProgress?.(start + span)
  return bytes
}

/**
 * @param {string} modelBase
 * @param {string} ortBase
 * @param {((fraction: number) => void) | undefined} onProgress
 * @returns {Promise<LoadedModel>}
 */
async function initialize(modelBase, ortBase, onProgress) {
  ort.env.wasm.wasmPaths = ortBase
  ort.env.wasm.numThreads = 1
  ort.env.wasm.simd = true

  const asset = (/** @type {string} */ name) => new URL(name, modelBase).href

  /** @type {string[]} */
  let itos
  try {
    const response = await fetch(asset('itos.json'))
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    itos = await response.json()
  } catch (error) {
    throw new ModelLoadError('The vocabulary could not be loaded.', { cause: error })
  }

  const [encoderBytes, decoderBytes] = await Promise.all([
    fetchProgress(asset('encoder-int8.onnx'), onProgress, 0, 0.55).catch(error => {
      throw error instanceof ModelLoadError ? error : new ModelLoadError('The encoder could not be loaded.', { cause: error })
    }),
    fetchProgress(asset('decoder-int8.onnx'), onProgress, 0.55, 0.4).catch(error => {
      throw error instanceof ModelLoadError ? error : new ModelLoadError('The decoder could not be loaded.', { cause: error })
    }),
  ])

  onProgress?.(0.95)
  try {
    const [encoder, decoder] = await Promise.all([
      ort.InferenceSession.create(encoderBytes, { executionProviders: ['wasm'] }),
      ort.InferenceSession.create(decoderBytes, { executionProviders: ['wasm'] }),
    ])
    onProgress?.(1)
    return {
      encoder,
      decoder,
      itos,
      opIds: new Set(itos.map((char, index) => (ARITY[char] ? index : -1)).filter(index => index >= 0)),
    }
  } catch (error) {
    throw new ModelLoadError('The model sessions could not be created.', { cause: error })
  }
}

/**
 * @param {string} modelBase
 * @param {string} ortBase
 * @param {((fraction: number) => void) | undefined} onProgress
 */
function loadModel(modelBase, ortBase, onProgress) {
  let pending = models.get(modelBase)
  if (!pending) {
    pending = initialize(modelBase, ortBase, onProgress).catch(error => {
      models.delete(modelBase)
      throw error
    })
    models.set(modelBase, pending)
  }
  return pending
}

/** @param {number[]} stack @param {string} char */
function advance(stack, char) {
  while (stack.length && stack[stack.length - 1] === 0) stack.pop()
  if (!stack.length) return
  stack[stack.length - 1] -= 1
  if (ARITY[char]) stack.push(ARITY[char])
  while (stack.length && stack[stack.length - 1] === 0) stack.pop()
}

/**
 * @param {LoadedModel} model
 * @param {number[]} stack
 * @param {Float32Array} logits
 * @param {number} step
 */
function decode(model, stack, logits, step) {
  const { itos, opIds } = model
  const width = itos.length
  const offset = step * width
  let maximum = -Infinity
  for (let index = 0; index < width; index += 1) {
    const value = logits[offset + index]
    if (value > maximum) maximum = value
  }
  let sum = 0
  for (let index = 0; index < width; index += 1) sum += Math.exp(logits[offset + index] - maximum)
  const logsum = maximum + Math.log(sum)

  let best = -Infinity
  let choice = -1
  if (!stack.length) {
    choice = EOS
    best = logits[offset + EOS] - logsum
  } else {
    for (let index = 4; index < width; index += 1) {
      if (step === 0 && !opIds.has(index)) continue
      const value = logits[offset + index] - logsum
      if (value > best) {
        best = value
        choice = index
      }
    }
  }
  if (choice < 0) throw new InferenceError('The decoder produced no allowed token.')
  return { choice, logprob: best }
}

/** @param {LoadedModel} model @param {Float32Array} input */
async function run(model, input) {
  const images = new ort.Tensor('float32', input, [1, 3, 224, 224])
  const encoded = await model.encoder.run({ images })
  const tokens = new BigInt64Array(MAX_LEN)
  tokens[0] = BigInt(BOS)
  const stack = [1]
  let score = 0
  let steps = 0
  let text = ''

  for (let step = 0; step < MAX_LEN; step += 1) {
    const output = await model.decoder.run({
      memory: encoded.memory,
      tokens: new ort.Tensor('int64', tokens, [1, MAX_LEN]),
    })
    const { choice, logprob } = decode(model, stack, /** @type {Float32Array} */ (output.logits.data), step)
    score += logprob
    steps += 1
    if (choice === EOS) break
    tokens[step + 1] = BigInt(choice)
    text += model.itos[choice]
    advance(stack, model.itos[choice])
  }

  const confidence = Math.exp(score / Math.max(1, steps))
  const valid = Boolean(text) && stack.length === 0
  return [{ ids: text, confidence, variant: 'em', valid }]
}

self.onmessage = async event => {
  const { type, requestId, input, modelBase, ortBase } = event.data || {}
  if (type !== 'recognize') return
  /** @type {LoadedModel} */
  let loaded
  try {
    loaded = await loadModel(modelBase, ortBase, fraction => {
      self.postMessage({ type: 'progress', requestId, fraction })
    })
  } catch (error) {
    const err = error instanceof ModelLoadError ? error : new ModelLoadError('The model could not be loaded.', { cause: error })
    self.postMessage({ type: 'error', requestId, name: err.name, message: err.message })
    return
  }
  try {
    const readings = await run(loaded, new Float32Array(input))
    self.postMessage({ type: 'result', requestId, readings })
  } catch (error) {
    const err = error instanceof InferenceError ? error : new InferenceError('The glyph could not be read.', { cause: error })
    self.postMessage({ type: 'error', requestId, name: err.name, message: err.message })
  }
}
