// From han-compose's font mixer example (js/examples/font-mixer/route.js, MIT), which the engine's
// package does not export.
// The tour visits every face along the pad's edges, crosses it along the diagonals,
// wanders through the interior, then sweeps stroke weight from light to heavy on the
// active face blend. Each phase starts and ends cleanly so the tour loops and any phase
// can be entered on its own.
import { radius, vertices, weightsAt } from './pentagon.js'

export const fps = 30
const hold = 0.45

const ease = (t) => (1 - Math.cos(Math.PI * t)) / 2
const smooth = (t) => t * t * (3 - 2 * t)

// A closed seven-lobed curve inside the pad, entered from and left to the first face.
function wander(styles, t) {
  const turn = 2 * Math.PI
  const reach = radius * Math.cos(Math.PI / 5)
  const free = smooth(Math.min(1, Math.min(t, 1 - t) / 0.12))
  const a = turn * 3 * t - Math.PI / 2,
    b = -turn * 4 * t - Math.PI / 2
  const weights = weightsAt([
    (1 - free) * vertices[0][0] + free * reach * (0.6 * Math.cos(a) + 0.4 * Math.cos(b)),
    (1 - free) * vertices[0][1] + free * reach * (0.6 * Math.sin(a) + 0.4 * Math.sin(b))
  ])
  return Object.fromEntries(styles.map((style, i) => [style, weights[i]]))
}

/**
 * @param {readonly string[]} styles
 * @param {number} seconds
 * @param {{ baseShares?: Record<string, number> | null, baseWeight?: number, minWeight?: number, maxWeight?: number }} [options]
 */
export function tour(styles, seconds, options = {}) {
  const minWeight = options.minWeight ?? 0.65
  const maxWeight = options.maxWeight ?? 1.5
  const baseWeight = Math.min(maxWeight, Math.max(minWeight, options.baseWeight ?? 1))
  const hasBaseShares =
    options.baseShares && styles.reduce((sum, style) => sum + Math.max(0, options.baseShares?.[style] ?? 0), 0) > 0
  const weightShares = hasBaseShares
    ? Object.fromEntries(styles.map((style) => [style, Math.max(0, options.baseShares?.[style] ?? 0)]))
    : { [styles[0]]: 1 }

  /** @type {{ shares: Record<string, number>, weight: number }[]} */
  const frames = [{ shares: { [styles[0]]: 1 }, weight: baseWeight }]
  const rest = Math.round(hold * fps)
  function pause() {
    for (let i = 0; i < rest; i++) frames.push(frames.at(-1))
  }
  function leg(from, to) {
    const steps = Math.round(seconds * fps)
    for (let i = 1; i < steps; i++) {
      const t = ease(i / steps)
      frames.push({ shares: { [styles[from]]: 1 - t, [styles[to]]: t }, weight: baseWeight })
    }
    frames.push({ shares: { [styles[to]]: 1 }, weight: baseWeight })
    pause()
  }
  function weightLeg(from, to, span) {
    const delta = Math.abs(to - from)
    if (delta < 1e-4) return
    const steps = Math.max(2, Math.round(seconds * fps * (delta / span)))
    for (let i = 1; i < steps; i++) {
      const t = ease(i / steps)
      frames.push({ shares: weightShares, weight: from + (to - from) * t })
    }
    frames.push({ shares: weightShares, weight: to })
    pause()
  }
  /** @type {{ name: string, start: number, end: number }[]} */
  const phases = []
  function phase(name, build) {
    const start = frames.length
    build()
    phases.push({ name, start, end: frames.length })
  }
  pause()
  phase('neighbours', () => {
    for (let i = 0; i < 5; i++) leg(i, (i + 1) % 5)
  })
  phase('distant', () => {
    for (let i = 0; i < 5; i++) leg((i * 2) % 5, (i * 2 + 2) % 5)
  })
  phase('free', () => {
    const steps = Math.round(5 * seconds * fps)
    for (let i = 1; i < steps; i++) frames.push({ shares: wander(styles, i / steps), weight: baseWeight })
    frames.push({ shares: { [styles[0]]: 1 }, weight: baseWeight })
  })
  phase('weight', () => {
    const span = Math.max(0.01, maxWeight - minWeight)
    frames.push({ shares: weightShares, weight: baseWeight })
    pause()
    weightLeg(baseWeight, minWeight, span)
    weightLeg(minWeight, maxWeight, span)
    weightLeg(maxWeight, baseWeight, span)
  })
  return { frames, phases }
}
