// Image analysis, cropping, preprocessing (auto-binarization, contrast, denoise, invert, rotation)
// and tensor preparation for the han2ids ONNX reader.

export const MIN_CUT = 0.02
export const MODEL_SIZE = 224

/** @typedef {{ x: number, y: number, w: number, h: number }} CropBox */
/** @typedef {{ inkBox: CropBox | null, transparent: boolean, inkLight: boolean }} InkAnalysis */
/** @typedef {'off' | 'auto' | 'manual'} BinarizeMode */
/** @typedef {'auto' | 'on' | 'off'} InvertMode */
/**
 * @typedef {{
 *   binarize?: BinarizeMode,
 *   threshold?: number,
 *   invert?: InvertMode,
 *   denoise?: boolean,
 *   contrast?: boolean,
 *   rotate?: 0 | 90 | 180 | 270,
 * }} PreprocessOptions
 */
/** @typedef {{ tensor: Float32Array, preview: Uint8ClampedArray, threshold: number, inverted: boolean }} PreparedInput */

/** @param {number} value @param {number} min @param {number} max */
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/** @param {File | null | undefined} file @returns {file is File} */
export function isImageFile(file) {
  return file != null && (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name))
}

/** Otsu threshold over a 256-bin luminance histogram. @param {Uint32Array} histogram @param {number} total */
export function otsu(histogram, total) {
  if (!total) return 127
  let sum = 0
  for (let value = 0; value < 256; value += 1) sum += value * histogram[value]

  let weightBackground = 0
  let sumBackground = 0
  let best = -1
  let threshold = 127

  for (let value = 0; value < 256; value += 1) {
    weightBackground += histogram[value]
    if (!weightBackground) continue
    const weightForeground = total - weightBackground
    if (!weightForeground) break
    sumBackground += value * histogram[value]
    const meanBackground = sumBackground / weightBackground
    const meanForeground = (sum - sumBackground) / weightForeground
    const between = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2
    if (between > best) {
      best = between
      threshold = value
    }
  }
  return threshold
}

/**
 * Find the ink bounding box and background polarity in an RGBA pixel buffer.
 * @param {Uint8ClampedArray} pixels
 * @param {number} width
 * @param {number} height
 * @returns {InkAnalysis}
 */
export function analyseInkPixels(pixels, width, height) {
  if (!width || !height) return { inkBox: null, transparent: false, inkLight: false }

  const border = Math.max(1, Math.round(Math.min(width, height) * 0.02))
  let borderCount = 0
  let borderOpaque = 0
  let borderLuma = 0
  const histogram = new Uint32Array(256)
  let histogramCount = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const alpha = pixels[offset + 3]
      const luma = Math.round(0.2126 * pixels[offset] + 0.7152 * pixels[offset + 1] + 0.0722 * pixels[offset + 2])
      const onBorder = x < border || y < border || x >= width - border || y >= height - border
      if (onBorder) {
        borderCount += 1
        if (alpha > 32) {
          borderOpaque += 1
          borderLuma += luma
        }
      }
      if (alpha > 16) {
        histogram[luma] += 1
        histogramCount += 1
      }
    }
  }

  const transparent = borderCount > 0 && borderOpaque / borderCount < 0.6
  const threshold = otsu(histogram, histogramCount)
  const backgroundLuma = borderOpaque ? borderLuma / borderOpaque : 255
  const brightBackground = backgroundLuma >= threshold

  let left = width
  let top = height
  let right = -1
  let bottom = -1
  let inkLuma = 0
  let inkCount = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const alpha = pixels[offset + 3]
      if (alpha <= 32) continue
      const luma = 0.2126 * pixels[offset] + 0.7152 * pixels[offset + 1] + 0.0722 * pixels[offset + 2]
      const ink = transparent ? true : brightBackground ? luma <= threshold : luma >= threshold
      if (!ink) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
      inkLuma += luma
      inkCount += 1
    }
  }

  if (right < left || bottom < top) {
    return { inkBox: null, transparent: false, inkLight: false }
  }

  return {
    inkBox: {
      x: left / width,
      y: top / height,
      w: (right - left + 1) / width,
      h: (bottom - top + 1) / height,
    },
    transparent,
    inkLight: inkCount > 0 && inkLuma / inkCount > 127,
  }
}

/** @param {HTMLImageElement} image @returns {InkAnalysis} */
export function analyseInk(image) {
  const width = image.naturalWidth
  const height = image.naturalHeight
  if (!width || !height) return { inkBox: null, transparent: false, inkLight: false }

  const scale = Math.min(1, 700 / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }))
  context.drawImage(image, 0, 0, w, h)
  const pixels = context.getImageData(0, 0, w, h).data
  return analyseInkPixels(pixels, w, h)
}

/** @param {CropBox} crop @returns {CropBox} */
export function clampCrop(crop) {
  const x = clamp(crop.x, 0, 1)
  const y = clamp(crop.y, 0, 1)
  let w = Math.min(clamp(crop.w, MIN_CUT, 1), 1 - x)
  let h = Math.min(clamp(crop.h, MIN_CUT, 1), 1 - y)
  let fx = x
  let fy = y
  if (w < MIN_CUT) {
    w = MIN_CUT
    fx = Math.max(0, 1 - MIN_CUT)
  }
  if (h < MIN_CUT) {
    h = MIN_CUT
    fy = Math.max(0, 1 - MIN_CUT)
  }
  return { x: fx, y: fy, w, h }
}

/**
 * Pad an ink box by `marginPercent` of its longer side in natural image pixels.
 * @param {CropBox | null} inkBox
 * @param {number} naturalWidth
 * @param {number} naturalHeight
 * @param {number} marginPercent
 * @returns {CropBox}
 */
export function cropForMargin(inkBox, naturalWidth, naturalHeight, marginPercent) {
  if (!inkBox || !naturalWidth || !naturalHeight) return { x: 0, y: 0, w: 1, h: 1 }
  const padding = (marginPercent / 100) * Math.max(inkBox.w * naturalWidth, inkBox.h * naturalHeight)
  const padX = padding / naturalWidth
  const padY = padding / naturalHeight
  return clampCrop({
    x: inkBox.x - padX,
    y: inkBox.y - padY,
    w: inkBox.w + 2 * padX,
    h: inkBox.h + 2 * padY,
  })
}

/** 3x3 median filter over a grayscale buffer to suppress isolated scan noise.
 * @param {Float32Array} source @param {number} width @param {number} height */
function medianFilter3x3(source, width, height) {
  const out = new Float32Array(source.length)
  const win = new Float32Array(9)
  for (let y = 0; y < height; y += 1) {
    const y0 = y > 0 ? y - 1 : 0
    const y2 = y + 1 < height ? y + 1 : height - 1
    for (let x = 0; x < width; x += 1) {
      const x0 = x > 0 ? x - 1 : 0
      const x2 = x + 1 < width ? x + 1 : width - 1
      win[0] = source[y0 * width + x0]
      win[1] = source[y0 * width + x]
      win[2] = source[y0 * width + x2]
      win[3] = source[y * width + x0]
      win[4] = source[y * width + x]
      win[5] = source[y * width + x2]
      win[6] = source[y2 * width + x0]
      win[7] = source[y2 * width + x]
      win[8] = source[y2 * width + x2]
      for (let i = 1; i < 9; i += 1) {
        const key = win[i]
        let j = i - 1
        while (j >= 0 && win[j] > key) {
          win[j + 1] = win[j]
          j -= 1
        }
        win[j + 1] = key
      }
      out[y * width + x] = win[4]
    }
  }
  return out
}

/** Build a 256-bin histogram from a [0..255] grayscale buffer. @param {Float32Array} gray */
function grayHistogram(gray) {
  const hist = new Uint32Array(256)
  for (let i = 0; i < gray.length; i += 1) {
    hist[clamp(Math.round(gray[i]), 0, 255)] += 1
  }
  return hist
}

/** Percentile contrast stretch (1%..99%) to lift faded scans or tinted backgrounds. @param {Float32Array} gray */
function stretchContrast(gray) {
  if (!gray.length) return
  const hist = grayHistogram(gray)
  const lowCut = Math.floor(gray.length * 0.01)
  const highCut = Math.ceil(gray.length * 0.99)
  let acc = 0
  let lo = 0
  let hi = 255
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v]
    if (acc >= lowCut) { lo = v; break }
  }
  acc = 0
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v]
    if (acc >= highCut) { hi = v; break }
  }
  if (hi - lo < 16 || (lo <= 4 && hi >= 251)) return
  const span = hi - lo
  for (let i = 0; i < gray.length; i += 1) {
    gray[i] = clamp(((gray[i] - lo) / span) * 255, 0, 255)
  }
}

/**
 * Preprocess an RGBA cropped image (resized to fit inside MODEL_SIZE x MODEL_SIZE) into:
 * - a 3 x 224 x 224 Float32Array tensor normalized to [-1, 1]
 * - a 224 x 224 RGBA Uint8ClampedArray preview
 * - the effective threshold and polarity decision
 * @param {Uint8ClampedArray} pixels
 * @param {number} width
 * @param {number} height
 * @param {PreprocessOptions} [options]
 * @returns {PreparedInput}
 */
export function preprocessPixels(pixels, width, height, options = {}) {
  const {
    binarize = 'auto',
    threshold: manualThreshold = 127,
    invert: invertMode = 'auto',
    denoise = false,
    contrast = true,
  } = options

  let gray = new Float32Array(width * height)
  let mean = 0
  for (let index = 0; index < gray.length; index += 1) {
    const offset = index * 4
    const value = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2]
    gray[index] = value
    mean += value
  }

  const autoInvert = gray.length > 0 && mean / gray.length < 127
  const inverted = invertMode === 'on' ? true : invertMode === 'off' ? false : autoInvert
  if (inverted) {
    for (let i = 0; i < gray.length; i += 1) gray[i] = 255 - gray[i]
  }

  if (denoise && width >= 3 && height >= 3) {
    gray = medianFilter3x3(gray, width, height)
  }

  if (contrast) {
    stretchContrast(gray)
  }

  const autoThreshold = otsu(grayHistogram(gray), gray.length)
  const effectiveThreshold = binarize === 'manual' ? clamp(Math.round(manualThreshold), 0, 255) : autoThreshold

  if (binarize === 'auto' || binarize === 'manual') {
    for (let i = 0; i < gray.length; i += 1) {
      gray[i] = gray[i] <= effectiveThreshold ? 0 : 255
    }
  }

  const plane = MODEL_SIZE * MODEL_SIZE
  const tensor = new Float32Array(3 * plane)
  tensor.fill(1)
  const preview = new Uint8ClampedArray(plane * 4)
  preview.fill(255)

  const left = Math.floor((MODEL_SIZE - width) / 2)
  const top = Math.floor((MODEL_SIZE - height) / 2)
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const value = gray[row * width + column]
      const normalized = (value / 255 - 0.5) / 0.5
      const target = (top + row) * MODEL_SIZE + left + column
      tensor[target] = normalized
      tensor[plane + target] = normalized
      tensor[2 * plane + target] = normalized
      const px = target * 4
      const byte = clamp(Math.round(value), 0, 255)
      preview[px] = byte
      preview[px + 1] = byte
      preview[px + 2] = byte
      preview[px + 3] = 255
    }
  }

  return { tensor, preview, threshold: effectiveThreshold, inverted }
}

/**
 * Backward-compatible wrapper returning only the 3 x 224 x 224 Float32Array tensor.
 * @param {Uint8ClampedArray} pixels
 * @param {number} width
 * @param {number} height
 * @param {PreprocessOptions} [options]
 * @returns {Float32Array}
 */
export function pixelsToModelTensor(pixels, width, height, options = { binarize: 'off', contrast: false }) {
  return preprocessPixels(pixels, width, height, options).tensor
}

/**
 * Extract the crop from `image`, apply rotation and preprocessing, and return both
 * the ONNX input tensor and a 224x224 RGBA preview buffer.
 * @param {HTMLImageElement} image
 * @param {CropBox} crop
 * @param {{ transparent?: boolean, inkLight?: boolean }} [imageInfo]
 * @param {PreprocessOptions} [preprocess]
 * @returns {PreparedInput}
 */
export function prepareModelInput(image, crop, imageInfo = {}, preprocess = {}) {
  const { transparent = false, inkLight = false } = imageInfo
  const rotate = preprocess.rotate ?? 0
  const naturalWidth = image.naturalWidth
  const naturalHeight = image.naturalHeight
  const sx = clamp(Math.floor(crop.x * naturalWidth), 0, naturalWidth - 1)
  const sy = clamp(Math.floor(crop.y * naturalHeight), 0, naturalHeight - 1)
  const ex = clamp(Math.ceil((crop.x + crop.w) * naturalWidth), sx + 1, naturalWidth)
  const ey = clamp(Math.ceil((crop.y + crop.h) * naturalHeight), sy + 1, naturalHeight)
  const sourceWidth = ex - sx
  const sourceHeight = ey - sy
  const rotated = rotate === 90 || rotate === 270
  const boxW = rotated ? sourceHeight : sourceWidth
  const boxH = rotated ? sourceWidth : sourceHeight
  const scale = MODEL_SIZE / Math.max(boxW, boxH)
  const width = Math.max(1, Math.round(boxW * scale))
  const height = Math.max(1, Math.round(boxH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }))
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.fillStyle = transparent && inkLight ? '#000' : '#fff'
  context.fillRect(0, 0, width, height)
  if (rotate) {
    context.translate(width / 2, height / 2)
    context.rotate((rotate * Math.PI) / 180)
    const drawW = rotated ? height : width
    const drawH = rotated ? width : height
    context.drawImage(image, sx, sy, sourceWidth, sourceHeight, -drawW / 2, -drawH / 2, drawW, drawH)
  } else {
    context.drawImage(image, sx, sy, sourceWidth, sourceHeight, 0, 0, width, height)
  }
  const pixels = context.getImageData(0, 0, width, height).data
  return preprocessPixels(pixels, width, height, preprocess)
}

/**
 * Extract the crop from `image` and build the 3 x 224 x 224 input tensor for han2ids.
 * @param {HTMLImageElement} image
 * @param {CropBox} crop
 * @param {{ transparent?: boolean, inkLight?: boolean }} [options]
 * @param {PreprocessOptions} [preprocess]
 * @returns {Float32Array}
 */
export function makeModelInput(image, crop, options = {}, preprocess = {}) {
  return prepareModelInput(image, crop, options, preprocess).tensor
}
