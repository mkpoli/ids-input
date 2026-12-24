// Drawings for the icons of the tabs and the menus, a few at once: the composer's drawer ends the
// drawing in progress when another is asked for, so each drawer is asked for one at a time, and each
// drawing is kept.
// A failed drawing is not kept, so asking again retries it. A caller that leaves aborts its
// request, so a page turned away from does not hold up the page being read.

/** @typedef {{ signal?: AbortSignal, priority?: number | (() => number) }} IconDrawOptions */
/** @typedef {{ signal?: AbortSignal, priority: () => number, resolve: (drawing: any) => void, cleanup: () => void }} IconWaiter */
/** @typedef {{ sequence: string, order: number, controller: AbortController, waiters: IconWaiter[], started: boolean, ending?: ReturnType<typeof setTimeout> }} QueueEntry */

/**
 * `draw(sequence, { signal })` answers a drawing or rejects; a drawing is cached by sequence. Given
 * several, each draws one sequence at a time, beside the others. A
 * sequence asked for again is answered from the cache, and a sequence already waiting is not asked
 * for twice. Queued requests run in priority order (lower number first, breaking ties in arrival
 * order); a priority function is read when choosing the next request so switching tabs moves its
 * neighbours ahead of tabs still waiting. An aborted request is removed from the queue and answers
 * null.
 * @typedef {(sequence: string, options?: { signal?: AbortSignal }) => Promise<any>} IconDraw
 * @param {IconDraw | IconDraw[]} draws
 * A drawing in progress that nobody waits for any more is ended after `grace` milliseconds, unless it
 * is asked for again by then: a list drawn anew drops its icons and asks for the same ones. `onbusy`
 * hears when there is something to draw and when all of it is done.
 * @param {{ gate?: <T>(fn: () => T) => Promise<T>, grace?: number, onbusy?: (busy: boolean) => void }} [options]
 * @returns {(sequence: string, options?: IconDrawOptions) => Promise<any>}
 */
export function createIconDrawings(draws, { gate, grace = 0, onbusy } = {}) {
  /** @type {Map<string, any>} */
  const drawn = new Map()
  /** @type {Map<string, QueueEntry>} */
  const asking = new Map()
  /** @type {QueueEntry[]} */
  const waiting = []
  /** The drawers with nothing to draw. */
  const idle = [draws].flat()
  let busy = false
  /** Say whether anything is still to be drawn, where that changed. */
  function tell() {
    if (busy === asking.size > 0) return
    busy = !busy
    onbusy?.(busy)
  }
  /** @param {QueueEntry} entry */
  function forget(entry) {
    if (asking.get(entry.sequence) === entry) asking.delete(entry.sequence)
    tell()
  }
  let scheduled = false
  let seq = 0

  /** @param {QueueEntry} entry */
  const entryPriority = entry => {
    let best = Infinity
    for (const waiter of entry.waiters) {
      const value = waiter.priority()
      if (value < best) best = value
    }
    return best
  }

  /** Remove and return the highest-priority waiting entry (lowest priority, then FIFO). */
  function pickNext() {
    if (!waiting.length) return undefined
    let bestIndex = 0
    let bestPriority = entryPriority(waiting[0])
    for (let i = 1; i < waiting.length; i++) {
      const priority = entryPriority(waiting[i])
      if (priority < bestPriority || (priority === bestPriority && waiting[i].order < waiting[bestIndex].order)) {
        bestIndex = i
        bestPriority = priority
      }
    }
    return waiting.splice(bestIndex, 1)[0]
  }

  function schedule() {
    if (!idle.length || scheduled) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      // A drawer that finds nothing left to draw is idle again at once.
      for (const draw of idle.splice(0, waiting.length)) void next(draw)
    })
  }

  /** @param {IconDraw} draw */
  async function next(draw) {
    try {
      while (waiting.length) {
        const startNext = () => {
          const entry = pickNext()
          if (!entry) return null
          entry.started = true
          if (!entry.waiters.length || entry.controller.signal.aborted) {
            forget(entry)
            return { entry, promise: null }
          }
          /** @type {Promise<any>} */
          let promise
          try { promise = Promise.resolve(draw(entry.sequence, { signal: entry.controller.signal })) }
          catch (error) { promise = Promise.reject(error) }
          return { entry, promise }
        }
        const started = gate ? await gate(startNext) : startNext()
        if (!started) break
        const { entry, promise } = started
        if (!promise) continue
        let drawing = null
        try { drawing = await promise } catch { drawing = null }
        forget(entry)
        const result = entry.controller.signal.aborted ? null : drawing
        if (result) {
          if (drawn.size > 120) drawn.delete(drawn.keys().next().value)
          drawn.set(entry.sequence, result)
        }
        const waiters = entry.waiters.splice(0)
        for (const waiter of waiters) {
          waiter.cleanup()
          waiter.resolve(result)
        }
      }
    } finally { idle.push(draw) }
  }

  return (sequence, { signal, priority = 0 } = {}) => {
    if (!sequence || signal?.aborted) return Promise.resolve(null)
    if (drawn.has(sequence)) return Promise.resolve(drawn.get(sequence))
    const getPriority = typeof priority === 'function' ? priority : () => priority
    let entry = asking.get(sequence)
    if (!entry) {
      entry = { sequence, order: ++seq, controller: new AbortController(), waiters: [], started: false }
      asking.set(sequence, entry)
      waiting.push(entry)
      tell()
    }
    const target = entry
    return new Promise(resolve => {
      /** @type {IconWaiter} */
      const waiter = {
        signal,
        priority: getPriority,
        resolve,
        cleanup: () => signal?.removeEventListener('abort', cancel),
      }
      const cancel = () => {
        const at = target.waiters.indexOf(waiter)
        if (at < 0) return
        target.waiters.splice(at, 1)
        waiter.cleanup()
        waiter.resolve(null)
        if (target.waiters.length) return
        const end = () => {
          if (target.waiters.length) return
          target.controller.abort()
          forget(target)
        }
        if (!target.started) {
          const q = waiting.indexOf(target)
          if (q >= 0) waiting.splice(q, 1)
          end()
        } else if (grace) target.ending = setTimeout(end, grace)
        else end()
      }
      signal?.addEventListener('abort', cancel, { once: true })
      clearTimeout(target.ending)
      target.waiters.push(waiter)
      schedule()
    })
  }
}
