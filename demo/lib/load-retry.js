/** How many times in a minute a page loads itself again. */
export const LOAD_TRIES = 3

/**
 * Loads the page again when its own entry module fails, which leaves it blank: just after a release
 * an edge can serve the new page before the new files. A chunk a running page asks for later is not
 * an element on the page, so an open editor is never reloaded. Written into each built page, so it
 * uses nothing from this module.
 * @param {Window} view @param {number} tries
 */
export function retryLoad(view, tries) {
  view.addEventListener('error', event => {
    const script = /** @type {HTMLScriptElement | null} */ (event.target)
    if (script?.tagName !== 'SCRIPT' || script.type !== 'module' || !script.src) return
    try {
      const key = 'ids-input:load-retry', now = Date.now()
      const recent = JSON.parse(view.sessionStorage.getItem(key) ?? '[]').filter((/** @type {number} */ at) => now - at < 60000)
      if (recent.length >= tries) return
      view.sessionStorage.setItem(key, JSON.stringify([...recent, now]))
      view.setTimeout(() => view.location.reload(), 1000 * 2 ** recent.length)
    } catch {
      // Without storage the tries cannot be counted, and an uncounted reload could repeat for ever.
    }
  }, true)
}

/** The inline script a page carries ahead of its modules. */
export const loadRetryScript = () => `(${retryLoad})(window,${LOAD_TRIES})`
