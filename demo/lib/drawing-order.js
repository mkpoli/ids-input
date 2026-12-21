// The order drawings are made in. The description being edited is drawn first; a font sample or a
// tab icon asked for while it loads waits until it is done, so the files it needs are not fetched
// beside the three other faces' exports and the icons' parts.

/**
 * `hold(loading)` says whether the main drawing is loading. `run(fn)` invokes `fn` once loading
 * ends without yielding between checking the hold and starting `fn`. `after(draw)` is `draw` held
 * back while it is: a call made then starts when the loading ends, and one aborted in the meantime
 * never starts.
 * @returns {{ hold: (loading: boolean) => void,
 *   run: <T>(fn: () => T) => Promise<T>,
 *   after: <A extends [string, { signal?: AbortSignal }?], T>(draw: (...args: A) => Promise<T>) => (...args: A) => Promise<T> }}
 */
export function createDrawingOrder() {
  let held = false
  /** @type {(() => void)[]} */
  let waiting = []
  /** @template T @param {() => T} fn @returns {Promise<T>} */
  const run = async fn => {
    while (held) await new Promise(resolve => waiting.push(() => resolve(undefined)))
    return fn()
  }
  return {
    hold(loading) {
      held = loading
      if (held) return
      const ready = waiting
      waiting = []
      for (const start of ready) start()
    },
    run,
    after: draw => (...args) => run(() => {
      args[1]?.signal?.throwIfAborted()
      return draw(...args)
    }),
  }
}
