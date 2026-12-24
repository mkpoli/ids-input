// One composer worker answering several drawers at once. A composer's drawer sends its worker one
// drawing at a time; over a shared worker each drawer has one in progress, and they read the export's
// files from the same memory, so a file two drawings need is fetched and unpacked once.

/** @typedef {{ postMessage(message: any): void, terminate(): void, onmessage: ((event: any) => any) | null, onerror: ((event: any) => any) | null }} WorkerLike */

/**
 * A maker of workers for `composerPreview`'s `worker` option, each a line to the one worker `make`
 * starts. A drawer ends its worker to drop a drawing it no longer needs: that closes its line, and
 * ends the shared worker only where no other line waits for a drawing. An error of the worker is
 * heard on every line, and the next drawing starts another.
 * @param {() => WorkerLike} make
 * @returns {() => WorkerLike}
 */
export function sharedWorker(make) {
  /** @typedef {{ line: WorkerLike, id: number, warm: boolean }} Asked */
  /** @type {{ worker: WorkerLike, asked: Map<number, Asked>, lines: Set<WorkerLike> } | null} */
  let shared = null
  let next = 0
  function connect() {
    if (shared) return shared
    const live = { worker: make(), asked: /** @type {Map<number, Asked>} */ (new Map()), lines: /** @type {Set<WorkerLike>} */ (new Set()) }
    live.worker.onmessage = ({ data }) => {
      const from = live.asked.get(data.id)
      if (!from) return
      // A sketch comes ahead of its drawing, which is still to be answered.
      if (!data.sketch) live.asked.delete(data.id)
      from.line.onmessage?.({ data: { ...data, id: from.id } })
    }
    live.worker.onerror = event => {
      event?.preventDefault?.()
      if (shared !== live) return
      shared = null
      live.worker.terminate()
      for (const line of [...live.lines]) line.onerror?.(event)
    }
    shared = live
    return live
  }
  return () => {
    /** The worker this line last asked, made when it first asks. @type {ReturnType<typeof connect> | null} */
    let on = null
    /** @type {WorkerLike} */
    const line = {
      onmessage: null,
      onerror: null,
      postMessage(message) {
        const live = on = connect()
        live.lines.add(line)
        const id = ++next
        live.asked.set(id, { line, id: message.id, warm: Boolean(message.warm) })
        live.worker.postMessage({ ...message, id })
      },
      terminate() {
        if (!on) return
        on.lines.delete(line)
        let dropped = false
        for (const [id, asked] of on.asked) if (asked.line === line) { on.asked.delete(id); dropped ||= !asked.warm }
        if (!dropped || shared !== on || [...on.asked.values()].some(asked => !asked.warm)) return
        shared = null
        on.worker.terminate()
      },
    }
    return line
  }
}
