import { describe, expect, it } from 'bun:test'

import worker, { composerFile } from '../composer/src/index.js'

/** An R2 binding over a Map, with the fields the Worker reads. */
const store = (files) => ({ COMPOSER: { get: async key => {
  const value = files.get(key)
  return value === undefined ? null : { body: value.body, size: value.body.length, httpEtag: `"${key}"`,
    text: async () => new TextDecoder().decode(value.body) }
} } })
const bytes = (text) => new TextEncoder().encode(text)
const call = (path, files, method = 'GET') => worker.fetch(new Request(`https://composer.test${path}`, { method }), store(files))

const exportFiles = () => new Map([
  ['versions.json', { body: bytes('["v1-serif-f7"]') }],
  ['v1-serif-f7/manifest.json', { body: bytes('{"format":7}') }],
  ['v1-serif-f7/g/65/65c0.json', { body: new Uint8Array([0x1f, 0x8b, 8]) }],
  ['v1-serif-f7/p/65c.json', { body: new Uint8Array([0x1f, 0x8b, 8]) }],
  ['v1-serif-f7/identity.json', { body: bytes('{"characters":"","sequences":"","e":{},"plain":""}') }],
  ['v1-serif-f7/OFL.txt', { body: bytes('SIL') }],
])

describe('the composer export Worker', () => {
  it('serves an export file with the type its reader expects', async () => {
    const manifest = await call('/v1-serif-f7/manifest.json', exportFiles())
    expect(manifest.status).toBe(200)
    expect(manifest.headers.get('content-type')).toBe('application/json')
    expect(manifest.headers.get('cache-control')).toContain('immutable')

    // A shard is gzip bytes under a .json name: sent as bytes, so nothing decodes them twice.
    for (const shard of ['/v1-serif-f7/g/65/65c0.json', '/v1-serif-f7/p/65c.json']) {
      const answer = await call(shard, exportFiles())
      expect(answer.status).toBe(200)
      expect(answer.headers.get('content-type')).toBe('application/octet-stream')
    }
    // The identity table is plain JSON, like the manifest and the layout.
    expect((await call('/v1-serif-f7/identity.json', exportFiles())).headers.get('content-type')).toBe('application/json')
    expect((await call('/v1-serif-f7/OFL.txt', exportFiles())).headers.get('content-type')).toContain('text/plain')
  })

  it('lists the versions with the export files, on a cache a publish can overtake', async () => {
    const versions = await call('/versions', exportFiles())
    expect(versions.status).toBe(200)
    expect(await versions.json()).toEqual(['v1-serif-f7'])
    // The list changes with a publish, so it is not kept for a year like a version's own files.
    expect(versions.headers.get('cache-control')).not.toContain('immutable')
  })

  it('answers a version it does not hold and a path that names no file', async () => {
    expect((await call('/v2-serif-f6/manifest.json', exportFiles())).status).toBe(404)
    expect((await call('/v1-serif-f7/manifest.json.gz', exportFiles())).status).toBe(404)
    expect((await call('/nofile', exportFiles())).status).toBe(404)
    expect((await call('/versions.json', exportFiles())).status).toBe(404)
    expect((await call('/v1-serif-f7/../../secrets.json', exportFiles())).status).toBe(404)
  })

  it('serves a delta version its own files, its base the rest, and not what it removed', async () => {
    const files = new Map([
      ['v1-sans-f7/manifest.json', { body: bytes('{"commit":"v1"}') }],
      ['v1-sans-f7/p/65c.json', { body: bytes('base shard') }],
      ['v1-sans-f7/p/gone.json', { body: bytes('dropped') }],
      ['v2-sans-f7/.delta.json', { body: bytes('{"base":"v1-sans-f7","removed":["p/gone.json"]}') }],
      ['v2-sans-f7/manifest.json', { body: bytes('{"commit":"v2"}') }],
    ])
    expect(await (await call('/v2-sans-f7/manifest.json', files)).text()).toBe('{"commit":"v2"}')
    const inherited = await call('/v2-sans-f7/p/65c.json', files)
    expect(inherited.status).toBe(200)
    expect(await inherited.text()).toBe('base shard')
    expect(inherited.headers.get('cache-control')).toContain('immutable')
    expect((await call('/v2-sans-f7/p/gone.json', files)).status).toBe(404)
    expect((await call('/v2-sans-f7/p/none.json', files)).status).toBe(404)
    // The base itself is unchanged by the delta.
    expect(await (await call('/v1-sans-f7/manifest.json', files)).text()).toBe('{"commit":"v1"}')
  })

  it('finds a delta written after the version was first asked for', async () => {
    const files = new Map([['v1-pen-f7/p/65c.json', { body: bytes('base shard') }]])
    // The publish writes `.delta.json` after the files: a request before it finds nothing.
    expect((await call('/v2-pen-f7/p/65c.json', files)).status).toBe(404)
    files.set('v2-pen-f7/.delta.json', { body: bytes('{"base":"v1-pen-f7","removed":[]}') })
    expect(await (await call('/v2-pen-f7/p/65c.json', files)).text()).toBe('base shard')
  })

  it('lets any site read an export, and answers a preflight', async () => {
    const file = await call('/v1-serif-f7/manifest.json', exportFiles())
    expect(file.headers.get('access-control-allow-origin')).toBe('*')
    const options = await call('/v1-serif-f7/manifest.json', exportFiles(), 'OPTIONS')
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-methods')).toContain('GET')
  })

  it('answers a head without a body, and refuses anything else', async () => {
    const head = await call('/v1-serif-f7/manifest.json', exportFiles(), 'HEAD')
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    expect((await call('/v1-serif-f7/manifest.json', exportFiles(), 'POST')).status).toBe(405)
  })

  it('reports a store it cannot read as unavailable rather than missing', async () => {
    const broken = { COMPOSER: { get: async () => { throw new Error('R2 down') } } }
    const response = await worker.fetch(new Request('https://composer.test/v1-serif-f7/manifest.json'), broken)
    expect(response.status).toBe(503)
  })

  it('keeps a file of the export out of reach when the path is not one it names', async () => {
    expect(await composerFile(store(exportFiles()), '/v1-serif-f7/../v1-serif-f7/manifest.json')).toBeNull()
    expect(await composerFile(store(exportFiles()), '/v1-serif-f7/not-json')).toBeNull()
  })

  it('reuses small immutable files from isolate memory without repeating R2 reads', async () => {
    const files = exportFiles()
    let gets = 0
    const env = {
      COMPOSER: {
        get: async key => {
          gets++
          const value = files.get(key)
          return value === undefined ? null : { body: value.body, size: value.body.length, httpEtag: `"${key}"`,
            text: async () => new TextDecoder().decode(value.body) }
        },
      },
    }
    const first = await worker.fetch(new Request('https://composer.test/v1-serif-f7/g/65/65c0.json'), env)
    const second = await worker.fetch(new Request('https://composer.test/v1-serif-f7/g/65/65c0.json'), env)
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(new Uint8Array([0x1f, 0x8b, 8]))
    expect(gets).toBe(1)
  })
})
