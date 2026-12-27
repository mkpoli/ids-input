// @ts-nocheck
// Static assets serve the workshop; sequence links receive their own preview tags, and a path that
// names no sequence gets a page that says so.
import { EMPTY_MARKS, OPERATORS, UNKNOWN, isComponent, isSelector, parse } from '../src/core/ids.js'
import { assertDocument, readShareDocument, toSequence } from '../src/document/index.js'
import { EXAMPLES } from '../demo/lib/examples.js'
import { shareHtml, routeFor } from './page.js'
import { LOCALIZED_PATHS, localizedHtml } from './locale.js'
import { cardResponse, characterFor } from './render.js'
import { versionResponse } from './version.js'

const ORIGIN = 'https://ids.mkpo.li'
const failure = (message, status) => new Response(message, { status, headers: { 'cache-control': 'no-store' } })

// A sequence's own letters: operators, the marks a draft leaves for an empty slot, selectors.
const LETTER = new Set([...OPERATORS.map(([operator]) => operator), ...EMPTY_MARKS, UNKNOWN])

/** @param {string} text */
const escapeHtml = text => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

/** @param {string} sequence */
const reads = sequence => Boolean(parse(sequence, { open: true }).tree)

/** The document a share token carries, or null where it is absent or unreadable.
 *  @param {string | null} token */
const documentFrom = token => {
  if (!token) return null
  try {
    const document = readShareDocument(token)
    assertDocument(document)
    return document
  } catch { return null }
}

/** Whether the text is spelt in a sequence's own letters, even where it does not parse: an older
 *  link, or a draft's address, which is worth opening rather than a miss. Latin letters and digits
 *  are the alphabet of paths in general, so their presence makes a word rather than a draft.
 *  @param {string} text */
const spells = text => Boolean(text.length) && !/[A-Za-z0-9]/.test(text)
  && [...text].every(char => LETTER.has(char) || isSelector(char) || isComponent(char))

/** The page a path that names no sequence gets: the text, and a way to open it as a draft.
 *  @param {URL} url @param {string} text @param {boolean} doomed  whether the text itself reads as
 *  a sequence attempt, which the copy then addresses */
function notFound(url, text, doomed = false) {
  const shown = escapeHtml(text)
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<title>${shown} — not found · IDS Workshop</title>
<style>
  :root { color-scheme: light dark; font-family: "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", system-ui, sans-serif; }
  *, *::before, *::after { box-sizing: border-box; }
  body { display: grid; place-content: center; min-height: 100dvh; margin: 0; padding: 2rem; line-height: 1.5; }
  main { display: grid; gap: 1rem; }
  p { margin: 0; max-width: 34em; color: color-mix(in srgb, CanvasText 70%, Canvas); }
  code { font-size: 1.6em; overflow-wrap: anywhere; color: CanvasText; }
  h1 { margin: 0; font-size: 1.1rem; font-weight: 600; }
  a { color: inherit; }
</style>
</head>
<body>
<main>
  <h1>Nothing at this address</h1>
  <p><code>${shown}</code></p>
  ${doomed
    ? '<p>An ideographic description sequence reads as its own path, like <code>⿰木口</code>. This text is not one, so nothing opened it.</p>'
    : '<p>No page or file lives here.</p>'}
  <p><a href="${escapeHtml(draft(url, text).href)}">Open it as a draft</a> · <a href="/">The workshop</a></p>
</main>
</body>
</html>
`
}

/** @param {Request} request @param {string} text @param {number} status */
const render = (request, text, status) => new Response(request.method === 'HEAD' ? null : text, {
  status,
  headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'max-age=0, must-revalidate',
  },
})

/** @typedef {{ ASSETS: { fetch: (request: Request | string) => Promise<Response> } }} Env */

/** The segment a path holds, decoded, or the raw path where it will not decode.
 *  @param {string} pathname */
function textOf(pathname) {
  const trimmed = pathname.replace(/\/+$/, '')
  try {
    return decodeURIComponent(trimmed.slice(1))
  } catch {
    return trimmed.slice(1)
  }
}

/** @param {URL} url @param {string} text */
const draft = (url, text) => {
  const target = new URL(url)
  target.pathname = '/'
  target.searchParams.set('ids', text)
  return target
}

/** A miss: the asset layer's answer, or, for a reader, the editor where the text is a sequence the
 *  path rule cannot carry, and this page otherwise.
 *  @param {Request} request @param {Env} env @param {URL} url */
async function miss(request, env, url) {
  const text = textOf(url.pathname)
  // `/⿰.口` is a sequence the path rule reads as a file, so the page would call it no sequence.
  if (reads(text)) return new Response(null, { status: 303, headers: { location: draft(url, text).href } })
  const response = await env.ASSETS.fetch(request)
  if (response.status !== 404 || request.headers.get('sec-fetch-mode') !== 'navigate') return response
  return render(request, notFound(url, text, spells(text)), 404)
}

/** @typedef {{ ASSETS: { fetch: (request: Request | string) => Promise<Response> },
 *   REPORT: { fetch: (request: Request) => Promise<Response> } }} Env */

export default {
  /** @param {Request} request @param {Env} env @param {ExecutionContext} ctx */
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    // The site has one scheme: a plain-HTTP address is the same page, so it moves to the secure one.
    if (url.protocol === 'http:' && url.hostname === 'ids.mkpo.li') {
      url.protocol = 'https:'
      return new Response(null, { status: 301, headers: { location: url.href } })
    }
    // A report leaves the page on its own origin and is handed to the intake Worker, whose routes
    // start at its root. Without that Worker bound, the dialog is told rather than the throw escaping.
    if (url.pathname === '/api/report') {
      if (!env.REPORT) return new Response(JSON.stringify({ error: 'The report intake is not connected.' }), {
        status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      })
      return env.REPORT.fetch(new Request(new URL('/', url), request))
    }
    if (url.pathname === '/api/version' && (request.method === 'GET' || request.method === 'HEAD')) {
      const answer = await versionResponse(env)
      return request.method === 'HEAD' ? new Response(null, answer) : answer
    }
    // The root, files and deeper paths belong to the asset layer, whose page keeps the root
    // canonical. A path that names a sequence reads its own address.
    if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request)
    const route = routeFor(url, EXAMPLES[0].sequence)
    let response
    if (route.error) response = failure(route.error, route.status)
    else {
      // The token carries the document, and the document carries its sequence. A document at the
      // root is a page of its own even when the address names no sequence; a token beside a file
      // is ignored, as it is everywhere else.
      const token = url.searchParams.get('doc')
      const linked = token && (route.kind !== 'asset' || url.pathname === '/') ? documentFrom(token) : null
      const sequence = linked ? toSequence(linked.root) : route.sequence
      const kind = linked && route.kind === 'asset' && url.pathname === '/' && !url.searchParams.get('ids') ? 'page' : route.kind
      // A page with a reading in every language names them all, and `?lang=` is that reading's own address.
      if (kind === 'asset' && LOCALIZED_PATHS.includes(url.pathname)) {
        const page = await env.ASSETS.fetch(new URL(url.pathname, url.origin).href)
        response = page.ok ? render(request, localizedHtml(await page.text(), url.pathname, url.searchParams.get('lang'), ORIGIN), 200) : page
      } else if (kind === 'asset') response = url.pathname === '/' ? await env.ASSETS.fetch(request) : await miss(request, env, url)
      // The root reads the text its `ids` holds whether or not it parses, so a miss there is the
      // share page; only a path can be no sequence.
      else if (kind === 'page' && url.pathname !== '/' && !reads(sequence)) {
        // An unreadable token leaves the address as it was; no document can say what it meant.
        if (url.searchParams.has('doc')) {
          const plain = await env.ASSETS.fetch(new URL('/index.html', url.origin).href)
          response = render(request, await plain.text(), plain.status)
        // Text in a sequence's letters but not a sequence: an older link or a draft. It belongs in
        // the editor, and a redirect leaves the address it came from readable.
        } else if (spells(sequence)) response = new Response(null, { status: 303, headers: { location: draft(url, sequence).href } })
        else response = render(request, notFound(url, sequence), 404)
      } else {
        try {
          if (kind === 'card') response = await cardResponse(env, ctx, sequence, linked, token ?? '', route.face)
          else {
            const template = await env.ASSETS.fetch(new URL('/index.html', url.origin).href)
            if (!template.ok) throw new Error('Page unavailable')
            const html = await template.text()
            // The page names the character its card draws, so the title, the description and the image agree.
            const char = await characterFor(env, sequence).catch(() => null)
            if (!html.includes('<title>IDS Workshop — Ideographic Description Sequence Editor</title>')) response = render(request, notFound(url, sequence), 404)
            else response = new Response(shareHtml(html, { sequence, char, origin: ORIGIN, doc: linked ? token : null, documentTitle: linked?.title ?? null }), { headers: {
              'content-type': 'text/html; charset=utf-8',
              'cache-control': 'max-age=0, must-revalidate',
              'x-og-sequence': encodeURIComponent(sequence),
            } })
          }
        } catch {
          response = failure('Preview unavailable', 500)
        }
      }
    }
    // Dynamic responses need their own indexing policy.
    const headers = new Headers(response.headers)
    // The build names every file under /assets/ by a hash of its content, so a copy a browser holds
    // stays right for good and a return visit asks the network for none of them. A 304 carries
    // the same rule, since its headers replace those the browser stored.
    if (route.kind === 'asset' && /^\/assets\/[^/]+$/.test(url.pathname) && (response.ok || response.status === 304)) headers.set('cache-control', 'public, max-age=31536000, immutable')
    if (url.hostname !== 'ids.mkpo.li') headers.set('x-robots-tag', 'noindex')
    return new Response(request.method === 'HEAD' ? null : response.body, {
      status: response.status, statusText: response.statusText, headers,
    })
  },
}
