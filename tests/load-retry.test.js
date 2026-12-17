import { describe, expect, it } from 'bun:test'
import { LOAD_TRIES, loadRetryScript } from '../demo/lib/load-retry.js'

const origin = 'https://ids.example'
const entry = { tagName: 'SCRIPT', type: 'module', src: `${origin}/assets/index.js` }

/** A page that runs the inline script, with its reloads recorded by their delay. */
function page({ storage = new Map(), blocked = false, href = `${origin}/` } = {}) {
  const delays = [], listeners = { error: new Set(), load: new Set() }
  const view = {
    addEventListener: (type, listener) => listeners[type].add(listener),
    removeEventListener: (type, listener) => listeners[type].delete(listener),
    get sessionStorage() {
      if (blocked) throw new Error('blocked')
      return { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }
    },
    setTimeout: (_, delay) => delays.push(delay),
    location: { origin, href, reload: () => {} },
  }
  new Function('window', loadRetryScript())(view)
  const tell = (type, event) => { for (const listener of [...listeners[type]]) listener(event) }
  return { delays, fail: target => tell('error', { target }), load: () => tell('load', {}) }
}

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

  it('takes one try for a page however many modules fail', () => {
    const { delays, fail } = page()
    fail(entry)
    fail(entry)
    expect(delays).toEqual([1000])
  })

  it('never reloads a page that has loaded', () => {
    const { delays, fail, load } = page()
    load()
    fail(entry)
    expect(delays).toEqual([])
  })

  it('counts the pages of one tab apart', () => {
    const storage = new Map()
    for (let embed = 0; embed < LOAD_TRIES + 2; embed++) {
      const { delays, fail } = page({ storage, href: `${origin}/embed.html?ids=${embed}` })
      fail(entry)
      expect(delays).toEqual([1000])
    }
  })

  it('leaves other failures alone', () => {
    const { delays, fail } = page()
    const others = [null, {}, { tagName: 'IMG', src: `${origin}/a.png` }, { tagName: 'LINK' }, { ...entry, type: '' }, { ...entry, src: 'https://other.example/a.js' }]
    for (const target of others) fail(target)
    expect(delays).toEqual([])
  })

  it('does not reload where the tries cannot be counted', () => {
    const { delays, fail } = page({ blocked: true })
    fail(entry)
    expect(delays).toEqual([])
  })
})
