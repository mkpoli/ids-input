import { describe, expect, test } from 'bun:test'
import { MODEL_SIZE, MIN_CUT, analyseInkPixels, clampCrop, cropForMargin, isImageFile, otsu, pixelsToModelTensor, preprocessPixels } from '../demo/lib/han2ids-image.js'

/** Helper to create a grayscale RGBA buffer from an array of 0..255 luma values. */
function makeRgba(values) {
  const buf = new Uint8ClampedArray(values.length * 4)
  for (let i = 0; i < values.length; i += 1) {
    buf[i * 4] = values[i]
    buf[i * 4 + 1] = values[i]
    buf[i * 4 + 2] = values[i]
    buf[i * 4 + 3] = 255
  }
  return buf
}

describe('han2ids-image', () => {
  test('otsu separates bimodal dark ink on white background', () => {
    const hist = new Uint32Array(256)
    hist[20] = 200
    hist[245] = 800
    const threshold = otsu(hist, 1000)
    expect(threshold).toBeGreaterThanOrEqual(20)
    expect(threshold).toBeLessThan(245)
  })

  test('analyseInkPixels finds dark glyph box on white background', () => {
    const w = 20, h = 20
    const pixels = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < w * h; i++) {
      pixels[i * 4] = 255
      pixels[i * 4 + 1] = 255
      pixels[i * 4 + 2] = 255
      pixels[i * 4 + 3] = 255
    }
    for (let y = 4; y <= 13; y++) {
      for (let x = 6; x <= 15; x++) {
        const i = (y * w + x) * 4
        pixels[i] = 10
        pixels[i + 1] = 10
        pixels[i + 2] = 10
      }
    }
    const result = analyseInkPixels(pixels, w, h)
    expect(result.transparent).toBe(false)
    expect(result.inkLight).toBe(false)
    expect(result.inkBox).toEqual({ x: 6 / 20, y: 4 / 20, w: 10 / 20, h: 10 / 20 })
  })

  test('analyseInkPixels detects light glyph on transparent background', () => {
    const w = 20, h = 20
    const pixels = new Uint8ClampedArray(w * h * 4)
    for (let y = 5; y <= 14; y++) {
      for (let x = 5; x <= 14; x++) {
        const i = (y * w + x) * 4
        pixels[i] = 240
        pixels[i + 1] = 240
        pixels[i + 2] = 240
        pixels[i * 4 + 3] = 255
        pixels[i + 3] = 255
      }
    }
    const result = analyseInkPixels(pixels, w, h)
    expect(result.transparent).toBe(true)
    expect(result.inkLight).toBe(true)
    expect(result.inkBox).toEqual({ x: 5 / 20, y: 5 / 20, w: 10 / 20, h: 10 / 20 })
  })

  test('cropForMargin pads and clamps ink box', () => {
    const crop = cropForMargin({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, 100, 100, 10)
    expect(crop.x).toBeCloseTo(0.15, 5)
    expect(crop.y).toBeCloseTo(0.15, 5)
    expect(crop.w).toBeCloseTo(0.6, 5)
    expect(crop.h).toBeCloseTo(0.6, 5)

    const clamped = clampCrop({ x: 0.995, y: 0.995, w: 0.001, h: 0.001 })
    expect(clamped.w).toBeCloseTo(MIN_CUT, 5)
    expect(clamped.h).toBeCloseTo(MIN_CUT, 5)
    expect(clamped.x).toBeCloseTo(1 - MIN_CUT, 5)
    expect(clamped.y).toBeCloseTo(1 - MIN_CUT, 5)
  })

  test('pixelsToModelTensor produces 3x224x224 tensor and inverts dark backgrounds', () => {
    const pixels = new Uint8ClampedArray(4 * 4 * 4)
    for (let i = 0; i < 16; i++) {
      pixels[i * 4 + 3] = 255
    }
    pixels[0] = 255
    pixels[1] = 255
    pixels[2] = 255
    const tensor = pixelsToModelTensor(pixels, 4, 4)
    expect(tensor.length).toBe(3 * MODEL_SIZE * MODEL_SIZE)
    const left = Math.floor((MODEL_SIZE - 4) / 2)
    const top = Math.floor((MODEL_SIZE - 4) / 2)
    const firstPixel = top * MODEL_SIZE + left
    const bgPixel = top * MODEL_SIZE + left + 1
    expect(tensor[firstPixel]).toBeCloseTo(-1, 5)
    expect(tensor[bgPixel]).toBeCloseTo(1, 5)
    expect(tensor[0]).toBe(1)
  })

  test('preprocessPixels auto-binarizes faded scan ink to pure black and white', () => {
    // Simulated yellowed/faded scan: background ~200, ink ~80
    const values = Array.from({ length: 16 }, (_, i) => (i < 4 ? 80 : 200))
    const { tensor, preview, threshold, inverted } = preprocessPixels(makeRgba(values), 4, 4, {
      binarize: 'auto',
      contrast: true,
      invert: 'auto',
    })
    expect(inverted).toBe(false)
    expect(threshold).toBeGreaterThanOrEqual(0)
    expect(threshold).toBeLessThan(255)
    const left = Math.floor((MODEL_SIZE - 4) / 2)
    const top = Math.floor((MODEL_SIZE - 4) / 2)
    const inkIdx = top * MODEL_SIZE + left
    const bgIdx = (top + 2) * MODEL_SIZE + left
    expect(tensor[inkIdx]).toBeCloseTo(-1, 5)
    expect(tensor[bgIdx]).toBeCloseTo(1, 5)
    expect(preview[inkIdx * 4]).toBe(0)
    expect(preview[bgIdx * 4]).toBe(255)
  })

  test('preprocessPixels respects manual threshold and explicit invert modes', () => {
    const values = [40, 110, 180, 240]
    const lowCut = preprocessPixels(makeRgba(values), 2, 2, {
      binarize: 'manual',
      threshold: 90,
      contrast: false,
      invert: 'off',
    })
    expect(lowCut.threshold).toBe(90)
    expect(lowCut.inverted).toBe(false)
    const left = Math.floor((MODEL_SIZE - 2) / 2)
    const top = Math.floor((MODEL_SIZE - 2) / 2)
    const p0 = top * MODEL_SIZE + left
    const p1 = top * MODEL_SIZE + left + 1
    // 40 <= 90 -> black (0), 110 > 90 -> white (255)
    expect(lowCut.preview[p0 * 4]).toBe(0)
    expect(lowCut.preview[p1 * 4]).toBe(255)

    const forcedInvert = preprocessPixels(makeRgba([240, 240, 240, 20]), 2, 2, {
      binarize: 'off',
      contrast: false,
      invert: 'on',
    })
    expect(forcedInvert.inverted).toBe(true)
    expect(forcedInvert.preview[p0 * 4]).toBe(15)
  })

  test('preprocessPixels denoise suppresses isolated single-pixel speckle', () => {
    // 5x5 white image with a single black dust pixel in the center
    const values = new Array(25).fill(250)
    values[12] = 10
    const { preview } = preprocessPixels(makeRgba(values), 5, 5, {
      binarize: 'auto',
      contrast: false,
      denoise: true,
      invert: 'off',
    })
    const left = Math.floor((MODEL_SIZE - 5) / 2)
    const top = Math.floor((MODEL_SIZE - 5) / 2)
    const center = (top + 2) * MODEL_SIZE + (left + 2)
    expect(preview[center * 4]).toBe(255)
  })

  test('isImageFile matches mime types and extensions', () => {
    expect(isImageFile(new File([], 'a.png', { type: 'image/png' }))).toBe(true)
    expect(isImageFile(new File([], 'a.webp', { type: '' }))).toBe(true)
    expect(isImageFile(new File([], 'a.ids.json', { type: 'application/json' }))).toBe(false)
    expect(isImageFile(null)).toBe(false)
  })
})
