import { describe, expect, it } from 'bun:test'
import { LOAD_TRIES, loadRetryScript } from '../demo/lib/load-retry.js'

/** A page that runs the inline script, with its reloads recorded by their delay. */
function page({ storage = new Map(), blocked = false } = {}) {
  const delays = []
  let fail
  const view = {
    addEventListener: (type, listener, capture) => { if (type === 'error' && capture) fail = target => listener({ target }) },
    get sessionStorage() {
      if (blocked) throw new Error('blocked')
      return { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }
    },
    setTimeout: (run, delay) => { delays.push(delay); run() },
    location: { reload: () => {} },
  }
  new Function('window', loadRetryScript())(view)
  return { delays, fail }
}
const entry = { tagName: 'SCRIPT', type: 'module', src: '/assets/index.js' }

describe('a page whose entry module fails', () => {
  it('loads again, waiting longer each time, and then stops', () => {
    const storage = new Map(), delays = []
    for (let load = 0; load < LOAD_TRIES + 2; load++) {
      const opened = page({ storage })
      opened.fail(entry)
      delays.push(...opened.delays)
    }
    expect(delays).toEqual([1000, 2000, 4000])
  })

  it('leaves other failures alone', () => {
    const { delays, fail } = page()
    for (const target of [null, {}, { tagName: 'IMG', src: '/a.png' }, { tagName: 'LINK' }, { tagName: 'SCRIPT', type: '', src: '/a.js' }]) fail(target)
    expect(delays).toEqual([])
  })

  it('does not reload where the tries cannot be counted', () => {
    const { delays, fail } = page({ blocked: true })
    fail(entry)
    expect(delays).toEqual([])
  })
})
