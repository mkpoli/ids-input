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

/**
 * Drawings nobody is waiting on, made one after another while no awaited one is outstanding: each
 * font sample loads its own face's export, and several at once slow every other drawing.
 * `hold(loading)` says whether the main drawing is loading, which goes first as well.
 * `ahead(promise)` counts an awaited drawing until it settles; `behind(draw)` is `draw` started in
 * its turn once none is left. A drawing aborted before its turn never starts and holds up no other.
 * @returns {{ hold: (loading: boolean) => void, ahead: <T>(drawing: Promise<T>) => Promise<T>,
 *   behind: <A extends [string, { signal?: AbortSignal }?], T>(draw: (...args: A) => Promise<T>) => (...args: A) => Promise<T> }}
 */
export function createBackgroundDrawings() {
  const order = createDrawingOrder()
  let awaited = 0, loading = false
  const update = () => order.hold(loading || awaited > 0)
  /** @type {Promise<unknown>} */
  let last = Promise.resolve()
  return {
    hold(main) { loading = main; update() },
    ahead(drawing) {
      awaited++
      update()
      const done = () => { awaited--; update() }
      drawing.then(done, done)
      return drawing
    },
    behind: draw => (...args) => {
      const signal = args[1]?.signal
      const turn = last.then(() => {
        signal?.throwIfAborted()
        return order.run(() => {
          signal?.throwIfAborted()
          return draw(...args)
        })
      })
      last = turn.catch(() => {})
      return turn
    },
  }
}
