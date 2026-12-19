// Web Worker running the han2ids int8 ONNX encoder/decoder via ONNX Runtime Web.
// Uses grammar-constrained beam search (default top-4) and supports dual-dialect checkpoints.
import * as ort from 'onnxruntime-web/wasm'

const MAX_LEN = 48
const BOS = 1
const EOS = 2
const DEFAULT_BEAM_SIZE = 4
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

/**
 * Operand count for a bare or parameterized IDC operator (e.g. '⿻' or '⿻[1:]').
 * @param {string} token
 * @returns {number | null}
 */
export function operatorArity(token) {
  if (ARITY[token]) return ARITY[token]
  if (token && token.length > 3 && ARITY[token[0]] && token[1] === '[' && token.endsWith(']')) {
    return ARITY[token[0]]
  }
  return null
}

/**
 * Dialect control tokens such as `<babel>` and `<zitools>` must never be emitted as leaves.
 * @param {string} token
 * @returns {boolean}
 */
export function isControlToken(token) {
  return Boolean(token) && token.length > 2 && token[0] === '<' && token[token.length - 1] === '>'
}

/** @typedef {{ encoder: import('onnxruntime-web').InferenceSession, decoder: import('onnxruntime-web').InferenceSession, itos: string[], opIds: Set<number>, controlIds: Set<number>, prefixTokens: Record<string, number> }} LoadedModel */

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
    if (total) onProgress?.(start + span * Math.min(1, loaded / total))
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
    /** @type {Record<string, number>} */
    const prefixTokens = {}
    for (const key of ['<babel>', '<zitools>']) {
      const idx = itos.indexOf(key)
      if (idx >= 0) prefixTokens[key] = idx
    }
    return {
      encoder,
      decoder,
      itos,
      prefixTokens,
      opIds: new Set(itos.map((char, index) => (operatorArity(char) ? index : -1)).filter(index => index >= 0)),
      controlIds: new Set(itos.map((char, index) => (isControlToken(char) ? index : -1)).filter(index => index >= 0)),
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
export function advance(stack, char) {
  while (stack.length && stack[stack.length - 1] === 0) stack.pop()
  if (!stack.length) return
  stack[stack.length - 1] -= 1
  const arity = operatorArity(char)
  if (arity) stack.push(arity)
  while (stack.length && stack[stack.length - 1] === 0) stack.pop()
}

/**
 * @param {number[]} stack @param {string} char @returns {number[]}
 */
function advanceBeam(stack, char) {
  const next = stack.slice()
  advance(next, char)
  return next
}

/**
 * @param {Pick<LoadedModel, 'itos' | 'opIds' | 'controlIds'>} model
 * @param {number[]} stack
 * @param {Float32Array} logits
 * @param {number} posIndex
 * @param {number} step
 */
export function decode(model, stack, logits, posIndex, step) {
  const { itos, opIds, controlIds } = model
  const width = itos.length
  const offset = posIndex * width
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
      if (controlIds.has(index)) continue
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

/**
 * Select the top `k` allowed token transitions at `step`.
 * @param {LoadedModel} model
 * @param {number[]} stack
 * @param {Float32Array} logits
 * @param {number} step
 * @param {boolean} requireOp
 * @param {number} k
 * @returns {{ choice: number, logprob: number }[]}
 */
function topAllowed(model, stack, logits, step, requireOp, k) {
  const { itos, opIds, controlIds } = model
  const width = itos.length
  const offset = step * width
  let maximum = -Infinity
  for (let i = 0; i < width; i += 1) {
    const v = logits[offset + i]
    if (v > maximum) maximum = v
  }
  let sum = 0
  for (let i = 0; i < width; i += 1) sum += Math.exp(logits[offset + i] - maximum)
  const logsum = maximum + Math.log(sum)

  if (!stack.length) {
    return [{ choice: EOS, logprob: logits[offset + EOS] - logsum }]
  }

  /** @type {{ choice: number, logprob: number }[]} */
  const best = []
  for (let i = 4; i < width; i += 1) {
    if (controlIds.has(i)) continue
    if (requireOp && !opIds.has(i)) continue
    const lp = logits[offset + i] - logsum
    if (best.length < k || lp > best[best.length - 1].logprob) {
      let pos = best.length
      while (pos > 0 && best[pos - 1].logprob < lp) pos -= 1
      best.splice(pos, 0, { choice: i, logprob: lp })
      if (best.length > k) best.pop()
    }
  }
  if (!best.length) throw new InferenceError('The decoder produced no allowed token.')
  return best
}

const ZITOOLS_CANONICAL_COMPONENTS = {
  '㇒': '丿', '㐅': '乂', '⺄': '㇈', '𤣩': '王', '牜': '牛', '𩙿': '飠',
  '𠆢': '人', '𠘨': '几', '⺮': '𥫗', '⺗': '㣺', '⻌': '辶', '⻍': '辶',
  '⻎': '辶', '⻖': '阝', '⻏': '阝', '⻕': '阝', '⺡': '氵', '⺨': '犭',
  '⺾': '艹', '⺍': '⺌', '⺐': '尢', '⺳': '罒', '⻂': '衤', '⻃': '覀',
  '⻊': '足', '⻗': '雨', '⻟': '飠', '⻠': '飠', '⻡': '食', '⻣': '骨',
  '⻤': '鬼',
}

/**
 * @param {string} text
 * @param {string} [dialect]
 * @returns {string}
 */
export function normalizeDialect(text, dialect = 'zitools') {
  if (!text || dialect !== 'zitools') return text
  return [...text].map(ch => ZITOOLS_CANONICAL_COMPONENTS[ch] ?? ch).join('')
}

/**
 * @param {Pick<LoadedModel, 'prefixTokens'>} model
 * @param {string} [dialect]
 * @returns {number | null}
 */
export function prefixFor(model, dialect = 'zitools') {
  if (dialect === 'zitools' && model.prefixTokens['<zitools>'] != null) {
    return model.prefixTokens['<zitools>']
  }
  return model.prefixTokens['<babel>'] ?? model.prefixTokens['<zitools>'] ?? null
}

/**
 * Grammar-constrained beam search returning up to `topK` unique valid IDS readings.
 * @param {LoadedModel} model
 * @param {Float32Array} input
 * @param {number} topK
 * @param {string} [dialect]
 * @returns {Promise<{ ids: string, confidence: number, variant: string, valid: boolean }[]>}
 */
async function runBeam(model, input, topK = DEFAULT_BEAM_SIZE, dialect = 'zitools') {
  const beamSize = Math.max(1, Math.min(6, topK))
  const images = new ort.Tensor('float32', input, [1, 3, 224, 224])
  const encoded = await model.encoder.run({ images })

  const initTokens = new BigInt64Array(MAX_LEN)
  initTokens[0] = BigInt(BOS)
  let startStep = 0
  const prefixId = prefixFor(model, dialect)
  if (prefixId != null) {
    initTokens[1] = BigInt(prefixId)
    startStep = 1
  }

  /** @type {{ tokens: BigInt64Array, stack: number[], text: string, score: number, steps: number, done: boolean }[]} */
  let beams = [{ tokens: initTokens, stack: [1], text: '', score: 0, steps: 0, done: false }]

  for (let step = startStep; step < MAX_LEN - 1; step += 1) {
    if (beams.every(beam => beam.done)) break
    /** @type {typeof beams} */
    const nextBeams = []
    for (const beam of beams) {
      if (beam.done) {
        nextBeams.push(beam)
        continue
      }
      const output = await model.decoder.run({
        memory: encoded.memory,
        tokens: new ort.Tensor('int64', beam.tokens, [1, MAX_LEN]),
      })
      const options = topAllowed(
        model,
        beam.stack,
        /** @type {Float32Array} */ (output.logits.data),
        step,
        step === startStep,
        beamSize,
      )
      for (const { choice, logprob } of options) {
        if (choice === EOS) {
          nextBeams.push({
            tokens: beam.tokens,
            stack: beam.stack,
            text: beam.text,
            score: beam.score + logprob,
            steps: beam.steps + 1,
            done: true,
          })
        } else {
          const nextTokens = beam.tokens.slice()
          nextTokens[step + 1] = BigInt(choice)
          const char = model.itos[choice]
          nextBeams.push({
            tokens: nextTokens,
            stack: advanceBeam(beam.stack, char),
            text: beam.text + char,
            score: beam.score + logprob,
            steps: beam.steps + 1,
            done: false,
          })
        }
      }
    }
    nextBeams.sort((a, b) => (b.score / Math.max(1, b.steps)) - (a.score / Math.max(1, a.steps)))
    beams = nextBeams.slice(0, beamSize)
  }

  /** @type {Map<string, { ids: string, confidence: number, variant: string, valid: boolean }>} */
  const unique = new Map()
  for (const beam of beams) {
    const ids = normalizeDialect(beam.text, dialect)
    if (!ids) continue
    const confidence = Math.exp(beam.score / Math.max(1, beam.steps))
    const valid = beam.stack.length === 0
    const existing = unique.get(ids)
    if (!existing || confidence > existing.confidence) {
      unique.set(ids, { ids, confidence, variant: 'em', valid })
    }
  }
  return [...unique.values()]
    .sort((a, b) => Number(b.valid) - Number(a.valid) || b.confidence - a.confidence)
    .slice(0, beamSize)
}

if (typeof self !== 'undefined') {
  self.onmessage = async event => {
    const { type, requestId, input, modelBase, ortBase, dialect, topK } = event.data || {}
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
      const readings = await runBeam(loaded, new Float32Array(input), topK ?? DEFAULT_BEAM_SIZE, dialect)
      self.postMessage({ type: 'result', requestId, readings })
    } catch (error) {
      const err = error instanceof InferenceError ? error : new InferenceError('The glyph could not be read.', { cause: error })
      self.postMessage({ type: 'error', requestId, name: err.name, message: err.message })
    }
  }
}
