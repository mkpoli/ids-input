/** How many times in a minute a page loads itself again. */
export const LOAD_TRIES = 3

/**
 * Loads the page again when its own entry module fails, which leaves it blank: just after a release
 * an edge can serve the new page before the new files. It listens until the page has loaded, so an
 * open editor is never reloaded, and counts by address, so several embeds in one tab do not share
 * their tries. Written into each built page, so it uses nothing from this module.
 * @param {Window} view @param {number} tries
 */
export function retryLoad(view, tries) {
  const stop = () => view.removeEventListener('error', failed, true)
  /** @param {Event} event */
  const failed = event => {
    const script = /** @type {HTMLScriptElement | null} */ (event.target)
    if (script?.tagName !== 'SCRIPT' || script.type !== 'module' || !script.src?.startsWith(`${view.location.origin}/`)) return
    stop()
    try {
      const key = `ids-input:load-retry ${view.location.href}`, now = Date.now()
      const recent = JSON.parse(view.sessionStorage.getItem(key) ?? '[]').filter((/** @type {number} */ at) => now - at < 60000)
      if (recent.length >= tries) return
      view.sessionStorage.setItem(key, JSON.stringify([...recent, now]))
      view.setTimeout(() => view.location.reload(), 1000 * 2 ** recent.length)
    } catch {
      // Without storage the tries cannot be counted, and an uncounted reload could repeat for ever.
    }
  }
  view.addEventListener('error', failed, true)
  view.addEventListener('load', stop, { once: true })
}

/** The inline script a page carries ahead of its modules. */
export const loadRetryScript = () => `(${retryLoad})(window,${LOAD_TRIES})`
