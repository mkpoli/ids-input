import { describe, expect, test } from 'bun:test'
import { tour } from '../demo/lib/font-mixer/route.js'

const STYLES = ['sans', 'serif', 'fangsong', 'regular', 'pen-writing']

describe('font-mixer tour weight transition', () => {
  test('includes a weight phase sweeping between minWeight and maxWeight on the active shares', () => {
    const baseShares = { sans: 0, serif: 0, fangsong: 1, regular: 0, 'pen-writing': 0 }
    const { frames, phases } = tour(STYLES, 1, { baseShares, baseWeight: 1, minWeight: 0.65, maxWeight: 1.5 })

    expect(phases.map((p) => p.name)).toEqual(['neighbours', 'distant', 'free', 'weight'])

    const weightPhase = phases.find((p) => p.name === 'weight')
    expect(weightPhase).toBeDefined()
    const slice = frames.slice(weightPhase.start, weightPhase.end)
    expect(slice.length).toBeGreaterThan(20)

    const weights = slice.map((f) => f.weight)
    expect(Math.min(...weights)).toBeCloseTo(0.65, 5)
    expect(Math.max(...weights)).toBeCloseTo(1.5, 5)
    expect(slice[0].weight).toBeCloseTo(1, 5)
    expect(slice.at(-1).weight).toBeCloseTo(1, 5)

    for (const frame of slice) {
      expect(frame.shares.fangsong).toBe(1)
      expect(frame.shares.sans).toBe(0)
    }
  })

  test('keeps baseWeight constant during face-blending phases', () => {
    const { frames, phases } = tour(STYLES, 0.5, { baseWeight: 1.2 })
    const weightPhase = phases.find((p) => p.name === 'weight')
    for (const frame of frames.slice(0, weightPhase.start - 1)) {
      expect(frame.weight).toBeCloseTo(1.2, 5)
    }
  })
})
