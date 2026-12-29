// Run after build:site: node tests/worker-og-runtime.mjs
// Exercises the actual bundled Worker and WASM without a listening development server.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { fromSequence, shareDocument } from '../src/document/index.js'
import { CARD_VERSION } from '../worker/card-version.js'

if (process.versions.bun) throw new Error('Run this workerd test with node; Bun does not support its Undici dispatcher')

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const directory = resolve(dist, '../dist-worker')
const modules = await Promise.all((await readdir(directory)).filter(name => /\.(js|wasm)$/.test(name)).sort((a, b) => (a === 'index.js' ? -1 : b === 'index.js' ? 1 : a.localeCompare(b))).map(async name => ({
  type: name.endsWith('.wasm') ? 'CompiledWasm' : 'ESModule',
  path: resolve(directory, name),
  contents: await readFile(resolve(directory, name)),
})))
/** The Worker over the built site, which answers 404 for the path `withheld`. @param {string | null} [withheld] */
const runtimeOver = (withheld = null) => new Miniflare(convertV4MiniflareOptions({ workers: [{
  name: 'og', modules, modulesRoot: directory, compatibilityDate: '2026-10-30',
  serviceBindings: { ASSETS: async request => {
    const path = decodeURIComponent(new URL(request.url).pathname)
    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path))
    if (!file.startsWith(dist) || path === withheld) return new Response(null, { status: 404 })
    try {
      return new Response(await readFile(file), { headers: { 'content-type': ({
        '.html': 'text/html', '.svg': 'image/svg+xml', '.js': 'application/javascript',
      })[extname(file)] ?? 'application/octet-stream' } })
    } catch { return new Response(null, { status: 404 }) }
  } },
}] }))
const runtime = runtimeOver()
try {
  const page = await runtime.dispatchFetch('https://ids.mkpo.li/%E2%BF%B0%E9%87%92%E5%93%A5')
  assert.equal(page.status, 200)
  assert.equal(page.headers.get('x-robots-tag'), null)
  const html = await page.text()
  assert.match(html, /og:url" content="https:\/\/ids.mkpo.li\/%E2%BF%B0%E9%87%92%E5%93%A5"/)
  assert.ok(html.includes(`og:image" content="https://ids.mkpo.li/og/%E2%BF%B0%E9%87%92%E5%93%A5.png?v=${CARD_VERSION}"`))
  const query = await runtime.dispatchFetch('https://branch-ids-input-workshop.mkpoli.workers.dev/?ids=a%2Fb')
  assert.equal(query.status, 200)
  assert.equal(query.headers.get('x-robots-tag'), 'noindex')
  assert.match(await query.text(), /https:\/\/ids.mkpo.li\/\?ids=a%2Fb/)
  const head = await runtime.dispatchFetch('https://ids.mkpo.li/木', { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
  const icon = await runtime.dispatchFetch('https://ids.mkpo.li/favicon.svg')
  assert.equal(icon.headers.get('content-type'), 'image/svg+xml')
  for (const [path, status] of [['/' + '木'.repeat(201), 414], ['/bad%ZZ', 400], ['/?ids=%0A', 400]]) {
    const answer = await runtime.dispatchFetch('https://ids.mkpo.li' + path)
    assert.equal(answer.status, status)
    assert.equal(answer.headers.get('cache-control'), 'no-store')
  }
  const image = await runtime.dispatchFetch('https://ids.mkpo.li/og/%E2%BF%B0%E9%87%92%E5%93%A5.png')
  assert.equal(image.status, 200, await (image.status === 200 ? Promise.resolve('') : image.text()))
  assert.equal(image.headers.get('content-type'), 'image/png')
  const png = Buffer.from(await image.arrayBuffer())
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16), 1200)
  assert.equal(png.readUInt32BE(20), 630)

  const document = fromSequence('⿰木口')
  document.root.children[0].transform = [{ type: 'affine', matrix: [1, 0, 0, 1, 200, 0] }]
  document.title = 'Moved 木'
  const token = shareDocument(document)
  assert.ok(token, 'the document carries a share token')
  const docPage = await runtime.dispatchFetch(`https://ids.mkpo.li/%E2%BF%B0%E6%9C%A8%E5%8F%A3?doc=${token}`)
  assert.equal(docPage.status, 200)
  const docHtml = await docPage.text()
  assert.match(docHtml, /<title>Moved 木 — IDS Workshop<\/title>/)
  assert.ok(docHtml.includes(`og:url" content="https://ids.mkpo.li/%E2%BF%B0%E6%9C%A8%E5%8F%A3?doc=${token}"`))
  assert.ok(docHtml.includes(`og:image" content="https://ids.mkpo.li/og/%E2%BF%B0%E6%9C%A8%E5%8F%A3.png?v=${CARD_VERSION}&amp;doc=${token}"`))
  const plainImage = await runtime.dispatchFetch('https://ids.mkpo.li/og/%E2%BF%B0%E6%9C%A8%E5%8F%A3.png')
  assert.equal(plainImage.status, 200)
  assert.equal(plainImage.headers.get('x-og-card'), 'sequence')
  const plainPng = Buffer.from(await plainImage.arrayBuffer())
  const docImage = await runtime.dispatchFetch(`https://ids.mkpo.li/og/%E2%BF%B0%E6%9C%A8%E5%8F%A3.png?doc=${token}`)
  assert.equal(docImage.status, 200)
  assert.equal(docImage.headers.get('x-og-card'), 'document')
  const docPng = Buffer.from(await docImage.arrayBuffer())
  assert.equal(docPng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(docPng.readUInt32BE(16), 1200)
  assert.equal(docPng.readUInt32BE(20), 630)
  assert.notEqual(Buffer.compare(docPng, plainPng), 0, 'the document card is not the sequence card')
  const flat = fromSequence('⿰木口')
  flat.title = 'Moved 木'
  const flatImage = await runtime.dispatchFetch(`https://ids.mkpo.li/og/%E2%BF%B0%E6%9C%A8%E5%8F%A3.png?doc=${shareDocument(flat)}`)
  assert.equal(flatImage.status, 200)
  assert.equal(flatImage.headers.get('x-og-card'), 'document')
  assert.notEqual(Buffer.compare(docPng, Buffer.from(await flatImage.arrayBuffer())), 0, 'the layer transform changes the document card')

  // The site names the engine it draws with, and each card the engine that drew it.
  const version = await (await runtime.dispatchFetch('https://ids.mkpo.li/api/version')).json()
  assert.match(version.han_compose, /^[0-9a-f]{40}$/)
  assert.match(version.site, /^[0-9a-f]{40}$/)
  assert.equal((await runtime.dispatchFetch(`https://ids.mkpo.li/og/${encodeURIComponent('⿰木口')}.png`)).headers.get('x-han-compose'), version.han_compose)

  // A card in another style is another picture, says which style it is, and an unknown style is refused.
  const plainCard = await runtime.dispatchFetch(`https://ids.mkpo.li/og/${encodeURIComponent('⿺小口')}.png`)
  // Read before the next request: undici cancels an unread body once the answer it came in is collected.
  const plainCardPng = Buffer.from(await plainCard.arrayBuffer())
  const woodblock = await runtime.dispatchFetch(`https://ids.mkpo.li/og/${encodeURIComponent('⿺小口')}.png?face=woodblock`)
  assert.deepEqual([plainCard.headers.get('x-og-face'), woodblock.headers.get('x-og-face'), woodblock.headers.get('x-og-drawing')], ['sans', 'woodblock', 'drawn'])
  assert.notEqual(Buffer.compare(plainCardPng, Buffer.from(await woodblock.arrayBuffer())), 0)
  assert.equal((await runtime.dispatchFetch('https://ids.mkpo.li/og/%E6%9C%A8.png?face=cursive')).status, 400)

  // A numbered component draws with its Sans cut, so a deployment without the cuts draws another card.
  const numbered = `https://ids.mkpo.li/og/${encodeURIComponent('⿰\u{F2A9}口')}.png`
  const cutImage = await runtime.dispatchFetch(numbered)
  assert.equal(cutImage.status, 200)
  const cutPng = Buffer.from(await cutImage.arrayBuffer())
  const bare = runtimeOver('/og/data/numbered-sans-outlines.json.gz')
  try {
    const bareImage = await bare.dispatchFetch(numbered)
    assert.equal(bareImage.status, 200)
    assert.notEqual(Buffer.compare(cutPng, Buffer.from(await bareImage.arrayBuffer())), 0, 'a numbered component is drawn with its Sans cut')
  } finally { await bare.dispose() }

  // A component written with a variant identifier draws as the form it names, from that form's
  // outline. A deployment without the outlines, or without the lists that name the form, draws the
  // plain component: one card, which is neither the form's nor the empty frame of a failed drawing.
  const cardOf = async (sequence, withheld = null) => {
    const over = withheld ? runtimeOver(withheld) : runtime
    try {
      const image = await over.dispatchFetch(`https://ids.mkpo.li/og/${encodeURIComponent(sequence)}.png`)
      assert.equal(image.status, 200)
      return { png: Buffer.from(await image.arrayBuffer()), drawing: image.headers.get('x-og-drawing') }
    } finally { if (withheld) await over.dispose() }
  }
  const formed = await cardOf('⿰氵壬q0012')
  const unlisted = await cardOf('⿰氵壬q0012', '/og/data/ucv.json.gz')
  const unoutlined = await cardOf('⿰氵壬q0012', '/og/data/ucv-outlines-sans.json.gz')
  assert.deepEqual([formed.drawing, unlisted.drawing, unoutlined.drawing], ['drawn', 'drawn', 'drawn'])
  assert.notEqual(Buffer.compare(formed.png, unoutlined.png), 0, 'a form no code point names is drawn from its outline')
  assert.equal(Buffer.compare(unlisted.png, unoutlined.png), 0, 'without the outlines the card is the plain component, as without the lists')
  // No outline answers for &GW-none;, so that card's frame is empty.
  assert.equal((await cardOf('⿰氵&GW-none;')).drawing, 'empty')
  // An entry is drawn as its description, with or without a letter in it.
  assert.equal((await cardOf('{士}⿱士口')).drawing, 'drawn')
  assert.equal((await cardOf('^⿰氵骨$(GHTJKPV)')).drawing, 'drawn')
  // Emoji in IDS (plain and with VS16) draw both the glyph and the sequence text from fallback shards.
  const emojiCard = await cardOf('⿰⿱🐱🍽⿳亠⿶凵🐳⿲🔥🔥🔥')
  assert.equal(emojiCard.drawing, 'drawn')
  assert.equal(emojiCard.png.readUInt32BE(16), 1200)
  assert.equal(emojiCard.png.readUInt32BE(20), 630)
  const vs16EmojiCard = await cardOf('⿰木🍽️')
  assert.equal(vs16EmojiCard.drawing, 'drawn')
  assert.equal(Buffer.compare(vs16EmojiCard.png, (await cardOf('⿰木🍽')).png), 0, 'VS16 emoji composes from the same outline as plain emoji')
  const zwjEmojiCard = await cardOf('⿱山⿰石🤷‍♂️')
  assert.equal(zwjEmojiCard.drawing, 'drawn')
  assert.equal(Buffer.compare(zwjEmojiCard.png, (await cardOf('⿱山⿰石🤷')).png), 0, 'ZWJ emoji composes from its bundled base outline instead of falling back to .notdef')
  assert.notEqual(Buffer.compare(emojiCard.png, (await cardOf('⿰⿱🐱🍽⿳亠⿶凵🐳⿲🔥🔥🔥', '/og/fonts/unicode/1f4.ttf')).png), 0, 'emoji sequence text uses its unicode fallback shard')

  // A component form fills a leaf that the bundled-only source would draw as one part; the card
  // must still find a scoped document rather than fall back to the sequence.
  const filledSequence = '⿰⿱文厂⿱文厂'
  const filled = fromSequence(filledSequence)
  filled.root.children[0].transform = [{ type: 'affine', matrix: [1, 0, 0, 1, 200, 0] }]
  filled.title = 'Filled form'
  const filledToken = shareDocument(filled)
  const filledImage = await runtime.dispatchFetch(`https://ids.mkpo.li/og/${encodeURIComponent(filledSequence)}.png?doc=${filledToken}`)
  assert.equal(filledImage.status, 200)
  assert.equal(filledImage.headers.get('x-og-card'), 'document')
  console.log(`Worker runtime passed; resvg PNG ${png.length} bytes, document cards ${docPng.length} and ${Buffer.from(await filledImage.arrayBuffer()).length} bytes, 1200 × 630`)
} finally { await runtime.dispose() }
