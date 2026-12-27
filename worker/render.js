// @ts-nocheck
// The image behind a share link: the sequence composed from the same export the editor draws from,
// laid out by `card.js`, rasterized, and kept in the cache. A sequence the composer cannot draw
// still gets a card, with the empty frame.
import { compose, dataUrls, sketch as composerSketch, unpack } from '@han-compose/composer'
import { emojiPrefix } from '@han-compose/composer/emoji'
import { hasUnicodeGlyph } from '@han-compose/composer/unicode'
import { documentView } from '@han-compose/composer/document-view'
import { boxCorners, documentForFace, documentRenderer } from '../src/document/index.js'
import { sourceFor } from '@han-compose/composer/source'
import { HOST_OUTLINES } from '@han-compose/composer/host'
import { cardSvg, SIZE, codePoint } from './card.js'
import { customLength } from '../src/core/custom.js'
import { JURCHEN_VARIANT, OPERATORS } from '../src/core/ids.js'
import { drawnText, plainText } from '../src/core/preview.js'
import { formedText } from '../src/core/forms.js'
import { createCustomComponents } from '../src/core/custom-components.js'
import { createUcvIndex } from '../src/core/ucv.js'
import { facesFor } from './fonts.js'
import { COMPOSER_BASE, COMPOSER_BASES } from '../demo/lib/composer.js'
import { EXAMPLES } from '../demo/lib/examples.js'
import { CARD_VERSION } from './card-version.js'
import { engineCommit } from './version.js'

const KEPT = 'public, max-age=86400, stale-while-revalidate=604800'

// Metadata requests do not need the rasterizer.
let started = null
const ready = () => started ??= import('@cf-wasm/resvg/workerd').then(async module => {
  await module.initResvg.ensure()
  return module.Resvg
})

/** A file of the built card assets, or null where the build left it out. @param {any} env @param {string} path */
const read = async (env, path) => {
  const answer = await env.ASSETS.fetch(new URL(`/og/${path}`, 'https://assets/'))
  // A missing file is answered with the app's page, so the type says whether the file is there.
  if (!answer.ok || answer.headers.get('content-type')?.startsWith('text/html')) return null
  return answer.arrayBuffer()
}

/**
 * How a source reads the outlines this deployment serves under `/og/data/`, where `og-assets.mjs`
 * copies the drawing engine's files: each by the name of the engine's `data/` path it answers for.
 * The loader leaves a file out unless it is copied to `data/`. With `forms`, the outlines of the
 * component variation forms no code point names are listed as the host's own.
 * @param {any} env @param {{ forms?: boolean }} [options]
 */
const loadFor = (env, { forms = false } = {}) => {
  const SERVED = /^sources\/([a-z-]+)\/outlines\.json\.gz$|^unicode\/outlines\/([0-9a-f]+\.json\.gz)$|^(?:numbered-sans-outlines|custom-forms)\.json\.gz$/
  /** The deployment's name for a file the engine names; the numbered components' Sans cuts keep theirs. @param {string} path */
  const served = path => path === HOST_OUTLINES ? 'ucv-outlines-sans.json.gz'
    : path.replace(SERVED, (name, script, shard) => script ? `${script}-outlines.json.gz` : shard ? `unicode-outlines/${shard}` : name)
  /** @type {Record<string, string>} */
  const loaders = forms ? { [HOST_OUTLINES]: new URL(`/og/data/${served(HOST_OUTLINES)}`, 'https://assets/').href } : {}
  for (const path of Object.keys(dataUrls)) {
    if (SERVED.test(path)) loaders[path] = new URL(`/og/data/${served(path)}`, 'https://assets/').href
  }
  return {
    loaders,
    // The files are the deployment's own: read from its assets by the path the engine names and
    // answered as the parsed file, which is what a bundled source reads (`records`, `unicode/...`).
    // A missing one is answered empty, as `outlines` on the page does; a dev server's page stands in
    // for a file it does not have, which the content type tells apart.
    read: async path => {
      const answer = await env.ASSETS.fetch(new URL(`/og/data/${served(path)}`, 'https://assets/'))
      if (!answer.ok || answer.headers.get('content-type')?.startsWith('text/html')) return {}
      return JSON.parse(await unpack(await answer.arrayBuffer()))
    },
  }
}

/** @type {Promise<Record<string, string>> | null} */
let index = null
const idsIndex = env => index ??= read(env, 'data/ids-index.json.gz')
  .then(async bytes => {
    if (bytes === null) throw new Error('data/ids-index.json.gz is not served')
    return JSON.parse(await unpack(bytes))
  })
  .catch(() => { index = null; return {} })

/** @type {Promise<import('../src/core/ucv.js').UcvIndex | null> | null} */
let variations = null
// The lists are kept once read; a read that fails is asked for again by the next card.
const ucvIndex = env => variations ??= read(env, 'data/ucv.json.gz')
  .then(async bytes => {
    if (bytes === null) throw new Error('data/ucv.json.gz is not served')
    return createUcvIndex(JSON.parse(await unpack(bytes)))
  })
  .catch(() => { variations = null; return null })

/** @type {Promise<ReturnType<typeof createCustomComponents> | null> | null} */
let custom = null
const customComponents = env => custom ??= read(env, 'data/custom-components.json.gz')
  .then(async bytes => {
    if (bytes === null) throw new Error('data/custom-components.json.gz is not served')
    return createCustomComponents(JSON.parse(await unpack(bytes)))
  })
  .catch(() => { custom = null; return null })

/**
 * Rewrite multi-codepoint emoji clusters (VS16, skin tone, ZWJ) to their base code point when a
 * bundled vector outline exists for it, so headless OG composition draws fitted outlines instead of
 * leaving raw `<text>` emoji slots that `resvg` cannot shape without system emoji fonts.
 * @param {string} sequence
 */
export function outlineEmoji(sequence) {
  let out = ''
  let changed = false
  for (let at = 0; at < sequence.length;) {
    const emoji = emojiPrefix(sequence.slice(at))
    if (emoji && emoji.length > (emoji.codePointAt(0) > 0xffff ? 2 : 1)) {
      const base = String.fromCodePoint(emoji.codePointAt(0))
      if (hasUnicodeGlyph(base)) {
        out += base
        changed = true
        at += emoji.length
        continue
      }
    }
    const cp = sequence.codePointAt(at) ?? 0
    const ch = String.fromCodePoint(cp)
    out += ch
    at += ch.length
  }
  return changed ? out : sequence
}

/**
 * The ways to draw a sequence, the first that the engine draws being the card's: custom components
 * and subtractions that name one (㇯雋隹, {33}, &CDP-8DDF;, &X-00033;) are rewritten to what draws
 * them, then each component with a variant identifier (壬q0012) is tried as its named form before
 * plain. Multi-codepoint emoji sequences with a bundled base outline are normalized before composing.
 * @param {any} env @param {string} sequence
 * @returns {Promise<{ sequence: string, forms: boolean }[]>}
 */
export async function waysToDraw(env, sequence) {
  const resolved = /[{&#(㇯]/.test(sequence) ? (await customComponents(env))?.drawable(sequence) ?? sequence : sequence
  const plain = outlineEmoji(plainText(resolved))
  const formed = outlineEmoji(await drawnText(resolved, async text => formedText(text, await ucvIndex(env))))
  return formed === plain ? [{ sequence: plain, forms: false }] : [{ sequence: formed, forms: true }, { sequence: plain, forms: false }]
}

/**
 * The first of `ways` that `draw` answers; the last failure where none does.
 * @template Way, Drawing @param {Way[]} ways @param {(way: Way) => Promise<Drawing>} draw @returns {Promise<Drawing>}
 */
export async function firstDrawn(ways, draw) {
  let failure
  for (const way of ways) {
    try { return await draw(way) } catch (error) { failure = error }
  }
  throw failure
}

/** One character, a Jurchen variant sequence counting as one. @param {string} text */
const isOneCharacter = text => [...text].length === 1 || JURCHEN_VARIANT.test(text)

/**
 * Rewrite every custom component in `sequence` to its BabelStone `{n}` alias (when known) so
 * `ids-index.json.gz` (keyed by BabelStone IDS) recognizes `&X-00047;` and `&CDP-8CBB;` too.
 * @param {string} sequence @param {ReturnType<typeof createCustomComponents> | null} dict
 * @returns {string[]}
 */
function indexAliases(sequence, dict) {
  if (!dict || !/[{&#]/.test(sequence)) return []
  let babel = ''
  let changed = false
  for (let at = 0; at < sequence.length;) {
    const len = customLength(sequence, at)
    if (len > 0) {
      const token = sequence.slice(at, at + len)
      const names = dict.form(token)?.names ?? []
      const numbered = names.find(name => name.startsWith('{'))
      if (numbered && numbered !== token) { babel += numbered; changed = true } else babel += token
      at += len
    } else {
      const cp = sequence.codePointAt(at) ?? 0
      const ch = String.fromCodePoint(cp)
      babel += ch
      at += ch.length
    }
  }
  return changed ? [babel] : []
}

/**
 * The character a sequence is, or describes: the sequence itself when it is one character or a
 * Jurchen variant sequence, else a character whose IDS it exactly is (resolving custom-form
 * aliases such as `&X-00047;` -> `{47}` against the index).
 * @param {any} env @param {string} sequence
 */
export async function characterOf(env, sequence) {
  if (isOneCharacter(sequence) && !OPERATORS.some(([operator]) => operator === sequence)) return sequence
  const table = await idsIndex(env)
  if (table[sequence]) return table[sequence]
  if (/[{&#]/.test(sequence)) {
    const dict = await customComponents(env)
    for (const alias of indexAliases(sequence, dict)) {
      if (table[alias]) return table[alias]
    }
  }
  return null
}

/**
 * The drawing of each unit, composed on its own, or null where one could not be. A single unit is
 * the sequence itself, whose drawing is given. @param {any} env @param {string[]} units @param {any} first
 */
async function drawUnits(env, units, first, face = 'sans') {
  if (units.length === 1) return [first]
  return await Promise.all(units.map((unit) => draw(env, unit, face).catch(() => null)))
}

/** The sequence composed in the style `face`, or null where it could not be.
 *  @param {any} env @param {string} sequence @param {string} [face] */
async function draw(env, sequence, face = 'sans') {
  // A form whose outline cannot be read is drawn as its plain component. The outlines of forms with
  // no character of their own (`&GW-…;`) are Sans cuts, so another style draws the plain component.
  const ways = (await waysToDraw(env, sequence)).filter(way => face === 'sans' || !way.sequence.includes('&GW-'))
  return await firstDrawn(ways, async ({ sequence, forms }) => {
    const { loaders, read } = loadFor(env, { forms })
    const source = sourceFor(sequence, { base: COMPOSER_BASES[face], fontStyle: face, loaders, read })
    await source.ready()
    return await compose(source, sequence, { separate: false, fontStyle: face })
  })
}

/**
 * The separated drawing of a document and its scoped view, or null where the composer cannot draw
 * it. A view can be incomplete while its drawing still shows the sequence.
 * @param {any} env @param {string} sequence @param {any} document
 */
async function drawDocument(env, sequence, document) {
  // A document's components carry no variant identifier (`assertDocument`).
  sequence = outlineEmoji(plainText(sequence))
  const { loaders, read } = loadFor(env)
  const source = sourceFor(sequence, { base: COMPOSER_BASE, separate: true, loaders, read })
  await source.ready()
  const drawing = await compose(source, sequence, { separate: true, fontStyle: 'sans' })
  const sketch = await composerSketch(source, sequence)
  return { view: documentView(documentForFace(document, 'sans'), drawing, sketch, { renderer: documentRenderer(drawing.stroke) }), drawing }
}

/**
 * Draw every distinct custom component token in `sequence` so the card can show its shape inline.
 * @param {any} env @param {string} sequence @returns {Promise<Record<string, any>>}
 */
async function drawCustomTokens(env, sequence, face = 'sans') {
  /** @type {Set<string>} */
  const tokens = new Set()
  for (let at = 0; at < sequence.length;) {
    const len = customLength(sequence, at)
    if (len > 0) { tokens.add(sequence.slice(at, at + len)); at += len }
    else at += (sequence.codePointAt(at) ?? 0) > 0xffff ? 2 : 1
  }
  if (!tokens.size) return {}
  /** @type {Record<string, any>} */
  const drawings = {}
  await Promise.all([...tokens].map(async token => {
    const made = await draw(env, token, face).catch(() => null)
    if (made) drawings[token] = made
  }))
  return drawings
}

/**
 * What `cardSvg` is given for a card. The units are passed only where the card draws several, so a
 * card of one drawing is laid out and labelled as a sequence.
 * @param {string} sequence @param {any} drawing @param {string | null} char
 * @param {{ units: string[], drawings: (any | null)[], codepoint?: string } | null} [shown] @param {any} [document]
 * @param {Record<string, any>} [customDrawings]
 */
export const cardParts = (sequence, drawing, char, shown = null, document = null, customDrawings = {}, face = 'sans') =>
  ({ sequence, drawing, char, face, units: shown?.units, drawings: shown?.drawings, codepoint: shown?.codepoint, document, customDrawings })

/** Rasterized card PNG. @param {any} env @param {string} sequence @param {any} drawing @param {string | null} char */
async function png(env, sequence, drawing, char, shown = null, document = null, customDrawings = {}, face = 'sans') {
  const Resvg = await ready()
  const units = shown?.units ?? [sequence]
  const { buffers, familyOf } = await facesFor(env, units.join('') + (char ?? '') + (shown?.codepoint ?? '') + (document?.title ?? ''))
  const render = await Resvg.async(cardSvg({ ...cardParts(sequence, drawing, char, shown, document, customDrawings, face), familyOf }), {
    font: { fontBuffers: buffers, defaultFontFamily: 'Noto Sans CJK JP', sansSerifFamily: 'Noto Sans CJK JP', loadSystemFonts: false },
    fitTo: { mode: 'original' },
  })
  try {
    const image = render.render()
    try { return image.asPng() } finally { image.free() }
  } finally { render.free() }
}

/**
 * The character an example names for a sequence: the one it writes, or for an abbreviation the
 * standard character it stands for. `composed` is the character the index says the sequence is, where
 * the example writes none.
 * @param {string} sequence @param {string | null} [composed]
 */
export function namedFor(sequence, composed = null) {
  const example = EXAMPLES.find(example => example.sequence === sequence)
  // An example that names a standard and no character is a form the project reads as unencoded;
  // the index's reading of the same IDS does not name it.
  const named = example?.char || example?.abbreviates || (example?.standard ? null : composed)
  return named && isOneCharacter(named) ? named : null
}

/**
 * The character a sequence is only read with: the named one, unless the index says it composes it.
 * @param {string | null} named @param {string | null} composed
 */
export const readWith = (named, composed) => named && named !== composed ? named : null

/** The character a card and its page both name: the example's, else the index's. @param {any} env @param {string} sequence */
export async function characterFor(env, sequence) {
  return namedFor(sequence, await characterOf(env, sequence))
}

/**
 * The units a card draws a named sequence in: the characters the sequence writes, each composed on
 * its own, when a component would otherwise stand in for one — 快 where the composer takes the 忄
 * from it, say. Each unit is the character it draws, so the card names it beside its code point. A
 * sequence that already writes its named character, or whose parts are not all plain characters,
 * stays one unit.
 * @param {any} env @param {string} sequence @param {string | null} named
 * @returns {Promise<string[]>}
 */
export async function unitsFor(env, sequence, named) {
  if (!named || !sequence.startsWith('⿰')) return [sequence]
  const pieces = [...sequence]
  // One operator, two plain characters: 3 pieces, with the operator first.
  if (pieces.length !== 3) return [sequence]
  const parts = pieces.slice(1)
  // The units are the character the sequence is read with, then the characters it writes; a written
  // character that is the named one already says which character, so the sequence stays whole.
  const written = parts.flatMap((part) => [...part].length === 1 ? [...part] : [])
  if (written.includes(named)) return [sequence]
  return [named, ...written]
}

/**
 * The card for `sequence` as a cacheable response. `ctx` carries the cache write past the answer.
 * `document` draws the sequence as the document carries it, and `token` keeps that card apart.
 * @param {any} env @param {any} ctx @param {string} sequence @param {any} [document]
 * @param {string} [token] @param {string} [face] The style the sequence is drawn in; a document's card is Sans.
 */
export async function cardResponse(env, ctx, sequence, document = null, token = '', face = 'sans') {
  if (document) face = 'sans'
  // The engine and the data that draw a card are part of its key, so neither is outlived by a kept copy.
  const engine = await engineCommit(env)
  const key = new URL(`https://card/${CARD_VERSION}/${engine ?? 'unnamed'}/${encodeURIComponent(sequence)}`)
  key.searchParams.set('data', COMPOSER_BASES[face])
  if (document) key.searchParams.set('doc', token)
  if (face !== 'sans') key.searchParams.set('face', face)
  const cache = globalThis.caches?.default
  const hit = await cache?.match(key)
  if (hit) return hit
  // The example names the character, else the index does. A sequence read with a character it does
  // not compose is shown as the characters it writes.
  const composed = await characterOf(env, sequence)
  const named = namedFor(sequence, composed)
  const char = named
  const units = await unitsFor(env, sequence, readWith(named, composed))
  // A document is one drawing, not the characters a sequence writes; when its layers cannot be
  // scoped, the card falls back to the separated drawing and still says it is a document. The
  // plain drawing is only made when no document drawing answered.
  const made = document ? await drawDocument(env, sequence, document).catch(() => null) : null
  // When a custom-component sequence exactly composes an encoded character (e.g. ⿹&X-00047;灬 -> 鳥),
  // draw that character's native glyph rather than a synthetic PUA fallback composition.
  const drawTarget = !document && composed && /[{&#]/.test(sequence) ? composed : sequence
  const sequenceDrawing = made?.drawing ?? await draw(env, drawTarget, face).catch(() => drawTarget === sequence ? null : draw(env, sequence, face).catch(() => null))
  const drawings = document ? [] : await drawUnits(env, units, sequenceDrawing, face)
  const shown = document ? null : units.length > 1 ? { units, drawings, codepoint: char ? codePoint(char) : undefined } : null
  const slots = made?.view ? [...made.view.frames.values()]
    .filter(frame => frame.node.kind === 'slot')
    .map(frame => boxCorners(frame.canvas, frame.box)) : []
  const drawn = document ? { scopes: made?.view.complete ? made.view.scopes : null, title: document.title ?? null, slots } : null
  const customDrawings = await drawCustomTokens(env, sequence, face)
  const body = await png(env, sequence, sequenceDrawing, char, shown, drawn, customDrawings, face)
  const answer = new Response(body, { headers: {
    'content-type': 'image/png', 'content-length': String(body.length), 'cache-control': KEPT,
    'x-og-card': document ? drawn.scopes ? 'document' : 'document-fallback' : 'sequence',
    'x-og-face': face,
    // Whether the engine drew the sequence, or the frame is empty.
    'x-og-drawing': sequenceDrawing ? 'drawn' : 'empty',
    // The han-compose commit that drew it: a kept copy names the engine of its own time.
    ...engine && { 'x-han-compose': engine },
  } })
  if (cache) ctx.waitUntil(cache.put(key, answer.clone()))
  return answer
}

export { SIZE }
