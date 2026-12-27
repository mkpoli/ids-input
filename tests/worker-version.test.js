import { expect, it } from 'bun:test'
import worker from '../worker/index.js'
import { engineCommit } from '../worker/version.js'

const version = { site: 'a'.repeat(40), han_compose: 'b'.repeat(40), han_compose_package: 'c'.repeat(40), built: '2026-12-27T00:00:00.000Z' }
/** @param {boolean} written */
const env = written => ({ ASSETS: {
  /** @param {Request | string} request */
  fetch: async request => written && new URL(typeof request === 'string' ? request : request.url).pathname === '/version.json'
    ? Response.json(version) : new Response('missing', { status: 404 }),
} })
const ask = (written, method = 'GET') => worker.fetch(new Request('https://ids.mkpo.li/api/version', { method }), env(written))

it('names the site and engine commits, kept by nothing and open to other sites', async () => {
  const answer = await ask(true)
  expect(answer.status).toBe(200)
  expect(answer.headers.get('cache-control')).toBe('no-store')
  expect(answer.headers.get('access-control-allow-origin')).toBe('*')
  expect(await answer.json()).toEqual(version)
  expect(await (await ask(true, 'HEAD')).text()).toBe('')
  expect(await engineCommit(env(true))).toBe(version.han_compose)
})

it('says so when the build names no version', async () => {
  const answer = await ask(false)
  expect(answer.status).toBe(503)
  expect(answer.headers.get('cache-control')).toBe('no-store')
  expect(await engineCommit(env(false))).toBeNull()
})
