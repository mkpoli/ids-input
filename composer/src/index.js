// The composer exports ids-input draws from: han-compose's `export-web` output, stored one folder per
// version in this Worker's own R2 bucket and served under `/<version>/`. A folder may hold only what
// differs from an earlier full version (`.delta.json`), which serves the rest. A version never changes once
// stored, so its files are cached for good, and a file a version lacks stays missing: that answer is
// kept at the edge for five minutes too. Any site may read them: an export is public and read-only,
// and a read sends no credentials.
//
// The bucket serves whatever it holds. Publishing is a copy into it (`scripts/publish_composer_export.sh`),
// so a new export needs no deploy here; `versions.json` at the root lists them, newest first.
const FILE = /^(?:[A-Za-z0-9_-]{1,64}\/){0,4}[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}\.(?:json|txt)(?:\.gz)?$/
const TYPES = { json: 'application/json', txt: 'text/plain; charset=utf-8' }
const SHARED = { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' }

/** The answer to another site's preflight for an export file. */
export const preflight = () => new Response(null, { status: 204, headers: {
  ...SHARED, 'access-control-allow-methods': 'GET, HEAD, OPTIONS', 'access-control-max-age': '86400' } })

/** `/<version>/` or `/<version>/<file>`, or null where the path names no file of an export. */
function split(path) {
  const trimmed = path.replace(/^\/+/, '')
  const slash = trimmed.indexOf('/')
  // The list of versions is read from the bucket every time: it changes with a publish, and it has no
  // long cache to overtake.
  if (slash < 0) return trimmed === 'versions' ? { key: 'versions.json' } : null
  const version = trimmed.slice(0, slash), file = trimmed.slice(slash + 1)
  if (!/^[A-Za-z0-9_.+-]{1,96}$/.test(version) || !FILE.test(file) || file.includes('..')) return null
  return { key: `${version}/${file}`, version }
}

/**
 * A version published as a delta holds only the files that differ from a full version, its base, and
 * names that base in `.delta.json` with the files the base holds and it does not. Null for a full
 * version. Only resolved deltas are kept per bucket binding in the isolate, since a published version
 * never changes; a missing one is asked again because the publish writes `.delta.json` after the files.
 * @type {WeakMap<object, Map<string, { base: string, removed: Set<string> }>>}
 */
const deltasByBucket = new WeakMap()
async function deltaOf(env, version) {
  let deltas = deltasByBucket.get(env.COMPOSER)
  if (!deltas) {
    deltas = new Map()
    deltasByBucket.set(env.COMPOSER, deltas)
  }
  const kept = deltas.get(version)
  if (kept) return kept
  const object = await env.COMPOSER.get(`${version}/.delta.json`)
  if (!object) return null
  const { base, removed = [] } = JSON.parse(await object.text())
  const parsed = { base, removed: new Set(removed) }
  if (deltas.size >= 256) deltas.clear()
  deltas.set(version, parsed)
  return parsed
}

// Hot immutable files kept in isolate memory per bucket binding so repeat reads avoid both
// `caches.default` overhead and R2 GetObject (especially on `*.workers.dev` where `caches.default`
// is a no-op). Only settled Uint8Array buffers are stored, bounded by entry count and byte weight.
const ISOLATE_MAX_ENTRIES = 1024
const ISOLATE_MAX_BYTES = 16 * 1024 * 1024
const ISOLATE_MAX_ENTRY_BYTES = 256 * 1024
/** @type {WeakMap<object, { map: Map<string, { bytes: Uint8Array, contentType: string, etag: string }>, weight: number }>} */
const filesByBucket = new WeakMap()

function isolateCache(bucket) {
  let state = filesByBucket.get(bucket)
  if (!state) {
    state = { map: new Map(), weight: 0 }
    filesByBucket.set(bucket, state)
  }
  return state
}

function getIsolate(bucket, key) {
  const { map } = isolateCache(bucket)
  const entry = map.get(key)
  if (!entry) return null
  map.delete(key)
  map.set(key, entry)
  return entry
}

function putIsolate(bucket, key, bytes, contentType, etag) {
  if (bytes.byteLength > ISOLATE_MAX_ENTRY_BYTES) return
  const state = isolateCache(bucket)
  const prev = state.map.get(key)
  if (prev) {
    state.map.delete(key)
    state.weight -= prev.bytes.byteLength
  }
  state.map.set(key, { bytes, contentType, etag })
  state.weight += bytes.byteLength
  for (const oldest of state.map.keys()) {
    if (state.map.size <= ISOLATE_MAX_ENTRIES && state.weight <= ISOLATE_MAX_BYTES) break
    const dropped = state.map.get(oldest)
    state.map.delete(oldest)
    if (dropped) state.weight -= dropped.bytes.byteLength
  }
}

/** Whether a key holds gzip bytes the client unpacks: a record shard (`g/`) or a host list (`p/`). */
const isShard = key => /^[^/]+\/[gp]\//.test(key)

/**
 * A file of an export, a 404 when the version lacks it, or null when the path names no file of one.
 * @param {{ COMPOSER: { get(key: string): Promise<any> } }} env
 * @param {string} path
 * @param {Request} [request]
 * @param {{ waitUntil(work: Promise<any>): void }} [ctx]
 */
export async function composerFile(env, path, request, ctx) {
  const found = split(path)
  if (!found) return null
  const live = found.key === 'versions.json'
  if (!live) {
    const held = getIsolate(env.COMPOSER, found.key)
    if (held) {
      return new Response(held.bytes, { headers: {
        'content-type': held.contentType,
        'content-length': String(held.bytes.byteLength),
        etag: held.etag,
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff', ...SHARED,
      } })
    }
  }
  const cache = request && typeof caches !== 'undefined' ? caches.default : null
  const key = request ? new Request(new URL(new URL(request.url).pathname, request.url)) : null
  const hit = cache && key ? await cache.match(key) : undefined
  if (hit) return hit
  let object
  try {
    object = await env.COMPOSER.get(found.key)
    // A file a delta does not hold is its base's, unless the delta removed it.
    const delta = !object && found.version ? await deltaOf(env, found.version) : null
    const file = found.version ? found.key.slice(found.version.length + 1) : ''
    if (delta && !delta.removed.has(file)) object = await env.COMPOSER.get(`${delta.base}/${file}`)
  } catch (error) {
    return Response.json({ detail: 'The export store could not be read.' }, { status: 503,
      headers: { 'cache-control': 'no-store', ...SHARED } })
  }
  let response
  if (object) {
    const contentType = isShard(found.key) || found.key.endsWith('.gz')
      ? 'application/octet-stream' : TYPES[found.key.split('.').pop()] ?? 'application/octet-stream'
    let body = object.body
    if (!live && object.size <= ISOLATE_MAX_ENTRY_BYTES) {
      const bytes = new Uint8Array(await new Response(object.body).arrayBuffer())
      putIsolate(env.COMPOSER, found.key, bytes, contentType, object.httpEtag)
      body = bytes
    }
    response = new Response(body, { headers: {
      // A record and a host list are gzip bytes under a .json name, which the client unpacks itself:
      // sent as bytes, so nothing on the way decodes or compresses them again.
      'content-type': contentType,
      'content-length': String(object.size), etag: object.httpEtag,
      'cache-control': live ? 'public, max-age=60' : 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff', ...SHARED,
    } })
  } else {
    response = Response.json({ detail: 'No such composer file.' },
      { status: 404, headers: { 'cache-control': 'public, max-age=300', ...SHARED } })
  }
  if (cache && key && ctx) ctx.waitUntil(cache.put(key, response.clone()))
  return response
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return preflight()
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return Response.json({ detail: 'Only GET and HEAD.' }, { status: 405, headers: SHARED })
    }
    const response = await composerFile(env, url.pathname, request, ctx)
      ?? Response.json({ detail: 'No such path. An export is /<version>/<file>.' }, { status: 404, headers: SHARED })
    return request.method === 'HEAD' ? new Response(null, { status: response.status, headers: response.headers }) : response
  },
}
