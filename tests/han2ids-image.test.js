import { describe, expect, test } from 'bun:test'
import { MODEL_SIZE, MIN_CUT, analyseInkPixels, clampCrop, cropForMargin, isImageFile, otsu, pixelsToModelTensor } from '../demo/lib/han2ids-image.js'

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
    // Mostly black background with a white pixel -> should invert so background becomes +1
    for (let i = 0; i < 16; i++) {
      pixels[i * 4] = 0
      pixels[i * 4 + 1] = 0
      pixels[i * 4 + 2] = 0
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
    // Inverted: white pixel becomes dark (-1), black background becomes light (+1)
    expect(tensor[firstPixel]).toBeCloseTo(-1, 5)
    expect(tensor[bgPixel]).toBeCloseTo(1, 5)
    // Padding outside 4x4 is +1 (white)
    expect(tensor[0]).toBe(1)
  })

  test('isImageFile matches mime types and extensions', () => {
    expect(isImageFile(new File([], 'a.png', { type: 'image/png' }))).toBe(true)
    expect(isImageFile(new File([], 'a.webp', { type: '' }))).toBe(true)
    expect(isImageFile(new File([], 'a.ids.json', { type: 'application/json' }))).toBe(false)
    expect(isImageFile(null)).toBe(false)
  })
})
