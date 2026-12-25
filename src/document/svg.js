// @ts-check
// Compose a document's scoped drawing into SVG. Component cuts become a mask scoped to their
// component; operator unions become groups; ㇯ is its first operand, which the composer draws without
// the strokes taken out, masked by its second only where that has an outline of its own. Layer transforms are already baked into the pieces by renderScopes. A component's own
// fill replaces the drawing's ink there, alpha included.
import { EMOJI_CUT_MATRIX, emojiPlace, emojiTransform } from '../core/preview.js'
import { fillPaint } from './fill.js'
/** @typedef {import('./render.js').Scope} Scope */
/** @typedef {import('./render.js').ScopeTree} ScopeTree */
/** @typedef {import('./transform.js').Piece} Piece */

/** @param {string} value */
const colour = value => /^#[0-9a-f]{3,8}$/i.test(value) ? value : '#000000'
/** @param {string} value */
const pathData = value => String(value).replace(/[\t\n\r]/g, ' ').replace(/[^MLHVCSQTAZmlhvcsqtaz0-9.,eE+\- ]/g, '')
/** @param {string} value */
const identifier = value => String(value).replace(/[^A-Za-z0-9_-]/g, '') || 'ids'
/** An attribute value safe between double quotes. @param {string} value */
const attribute = value => String(value).replace(/[&<"]/g, character => character === '&' ? '&amp;' : character === '<' ? '&lt;' : '&quot;')

/** @param {Piece} piece @param {string} fill */
const path = (piece, fill) => `<path d="${pathData(piece.d)}" fill="${fill}" fill-rule="${piece.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'}"/>`

/** A component's positive pieces in one opaque paint. A translucent fill puts its alpha on a group
 *  around them, so overlapping pieces composite once and a nonzero or evenodd winding never leaks
 *  into another piece's fill.
 *  @param {import('./render.js').ComponentScope} scope @param {string} paint */
const paintedPieces = (scope, paint) => scope.positive.map(piece => path(piece, paint)).join('')

/** @typedef {{ text: string, box: number[], leaf?: number, flip?: [boolean, boolean], cut?: boolean, restored?: boolean }} EmojiItem */

/** An emoji as one SVG `<text>`, escaped and centred in its box at the size its font draws it, with any
 *  reflection and the canvas matrix of the layer it stands for.
 * @param {EmojiItem} item @param {string} [attribute] @param {number[] | null} [matrix] */
const emojiText = (item, attribute = '', matrix = null) => {
  const { x, y, size } = emojiPlace(item)
  const text = item.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const reflect = [matrix ? `matrix(${matrix.map(value => Math.round(value * 1e4) / 1e4).join(' ')})` : '', emojiTransform(item)].filter(Boolean).join(' ')
  return `<text${attribute}${reflect ? ` transform="${reflect}"` : ''} x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="${size}" font-family="system-ui, sans-serif">${text}</text>`
}
/** How far past the 1000-unit canvas ink is still drawn. Woodblock strokes and bold weights run a little
 *  over the em, and a cut at the canvas itself would end them flat. */
const BLEED = 40
const CANVAS = `x="${-BLEED}" y="${-BLEED}" width="${1000 + 2 * BLEED}" height="${1000 + 2 * BLEED}"`
/** @typedef {{ ink?: string, background?: string | null, size?: number, idPrefix?: string, padding?: number, slots?: number[][], emoji?: EmojiItem[] | null, cut?: string | null, cutLeaf?: number | null, layers?: boolean }} SvgOptions */
/** @typedef {{ defs: string, body: string, background: string, width: number, padding: number, span: number }} ScopedMarkup */

/**
 * Build the defs and body of a scoped drawing without the wrapping `<svg>`. A preview can inject
 * these into its own canvas SVG; `scopesSvg` wraps them for a standalone file. `ink` and
 * `background` are `#rgb`/`#rrggbb` colours; `size` is the pixel width and height of the 1000-unit
 * canvas. `idPrefix` keeps mask IDs distinct when several drawings share a page.
 * @param {ScopeTree} drawing @param {SvgOptions} [options]
 * @returns {ScopedMarkup}
 */
export function scopesMarkup(drawing, { ink = '#000000', background = null, size = 1000, idPrefix = 'ids', padding = 0, slots = [], emoji = null, cut = '', cutLeaf = null, layers = false } = {}) {
  const fill = ink === 'currentColor' ? 'currentColor' : colour(ink), back = background === null ? null : colour(background)
  const width = Math.max(1, Math.round(Number.isFinite(size) ? size : 1000))
  const pad = Math.round(Math.max(0, Math.min(Number.isFinite(padding) ? padding : 0, 0.5)) * 1000 * 100) / 100
  const span = 1000 + 2 * pad
  const prefix = identifier(idPrefix)
  const clipId = `${prefix}-clip`
  const defs = [`<clipPath id="${clipId}" clipPathUnits="userSpaceOnUse"><rect ${CANVAS}/></clipPath>`]
  let count = 0
  /** @param {string} id */
  const mask = id => `mask="url(#${id})"`

  /** @param {import('./render.js').ComponentScope} scope */
  function componentMask(scope) {
    const id = `${prefix}-m${++count}`
    defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" ${CANVAS}><rect ${CANVAS} fill="#000000"/>${scope.positive.map(piece => path(piece, '#ffffff')).join('')}${scope.negative.map(piece => path(piece, '#000000')).join('')}</mask>`)
    return id
  }
  /** @param {import('./render.js').ComponentScope} scope */
  function componentInk(scope) {
    const paint = fillPaint(scope.fill, fill)
    const cut = scope.negative.length > 0
    const ink = cut
      ? `<rect ${CANVAS} fill="${paint.colour}" ${mask(componentMask(scope))}${layers ? ' pointer-events="none"' : ''}/>`
      : paintedPieces(scope, paint.colour)
    const alpha = Math.round(paint.opacity * 1000) / 1000
    const painted = alpha < 1 ? `<g opacity="${alpha}">${ink}</g>` : ink
    // A mask hides ink from the eye but not from hit testing, so a cut part keeps its positive
    // outline as a transparent target. A preview can also name the part its ink belongs to, so a
    // click lands on what is painted.
    const target = layers && cut
      ? scope.positive.map(piece => `<path d="${pathData(piece.d)}" fill="transparent" fill-rule="${piece.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'}" pointer-events="all"/>`).join('')
      : ''
    return layers ? `<g data-layer="${attribute(scope.node)}">${painted}${target}</g>` : painted
  }
  /** @param {Scope} scope @param {string} tone @returns {string} */
  function silhouette(scope, tone = '#ffffff') {
    if (scope.kind === 'slot') return ''
    if (scope.kind === 'component') {
      if (!scope.negative.length) return scope.positive.map(piece => path(piece, tone)).join('')
      return `<g ${mask(componentMask(scope))}><rect ${CANVAS} fill="${tone}"/></g>`
    }
    if (scope.kind === 'group') return scope.child ? silhouette(scope.child, tone) : ''
    if (scope.op === '㇯' && scope.children.length >= 2) {
      const [first, second] = scope.children
      if (first.kind === 'slot') return ''
      if (!inked(second)) return silhouette(first, tone)
      return `<g ${mask(subtractMask(second))}>${silhouette(first, tone)}</g>`
    }
    return `<g>${scope.children.map(child => silhouette(child, tone)).join('')}</g>`
  }
  /** Whether a scope draws anything. The composer gives a part it has already taken out no outline.
   * @param {Scope} scope @returns {boolean} */
  const inked = scope => scope.kind === 'component' ? scope.positive.some(piece => piece.d !== '')
    : scope.kind === 'group' ? inked(scope.child)
      : scope.kind === 'operator' && (scope.op === '㇯' ? scope.children.slice(0, 1) : scope.children).some(inked)
  /** A mask that is white outside `scope` and black inside it. @param {Scope} scope */
  function subtractMask(scope) {
    const id = `${prefix}-m${++count}`
    defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" ${CANVAS}><rect ${CANVAS} fill="#ffffff"/>${silhouette(scope, '#000000')}</mask>`)
    return id
  }
  /** @param {Scope} scope @returns {string} */
  function render(scope) {
    if (scope.kind === 'slot') return ''
    if (scope.kind === 'component') return componentInk(scope)
    if (scope.kind === 'group') return scope.child ? render(scope.child) : ''
    if (scope.op === '㇯' && scope.children.length >= 2) {
      const [first, second] = scope.children
      if (first.kind === 'slot') return ''
      if (!inked(second)) return render(first)
      return `<g ${mask(subtractMask(second))}>${render(first)}</g>`
    }
    return `<g>${scope.children.map(render).join('')}</g>`
  }

  const body = drawing.root ? render(drawing.root) : ''
  const backgroundRect = back ? `<rect x="${-pad}" y="${-pad}" width="${span}" height="${span}" fill="${back}"/>` : ''
  /** @param {number[]} box */
  const slotRect = box => {
    const [x, y, width, height] = box.slice(0, 4).map(Number)
    if ([x, y, width, height].some(value => !Number.isFinite(value)) || width <= 0 || height <= 0) return ''
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="18" fill="none" stroke="${fill}" stroke-width="5" stroke-dasharray="12 8" opacity="0.55"/>`
  }
  const slotsMarkup = slots.map(slotRect).join('')
  // Emoji are text in the page's font, which the composer leaves to the page. Cut ones only erase:
  // they join a mask the ink takes and stay out of the visible pass.
  const all = emoji ?? []
  const cutEmoji = all.filter(item => item.cut), shownEmoji = all.filter(item => !item.cut)
  const cutPath = pathData(cut ?? '')
  // The composer sends emoji boxes and the cut path in its own coordinates; the frame of the layer
  // each stands for puts them where the ink is after a layer is moved.
  /** @param {number | null | undefined} leaf @returns {number[] | null} */
  const frameOf = leaf => typeof leaf === 'number' ? drawing.leafFrames?.get(leaf) ?? null : null
  /** @param {number | null | undefined} leaf @param {string} [attribute] */
  const matrixOf = (leaf, attribute = 'transform') => {
    const matrix = frameOf(leaf)
    return matrix ? ` ${attribute}="matrix(${matrix.map(value => Math.round(value * 1e4) / 1e4).join(' ')})"` : ''
  }
  let emojiMask = ''
  if (cutEmoji.length || cutPath) {
    const id = `${prefix}-emoji`
    defs.push(`<filter id="${id}-cut" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${EMOJI_CUT_MATRIX}"/></filter>`)
    defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" ${CANVAS}><rect ${CANVAS} fill="#ffffff"/>${cutPath ? `<path d="${cutPath}" fill="#000000"${matrixOf(cutLeaf)}/>` : ''}${cutEmoji.map(item => emojiText(item, ` filter="url(#${id}-cut)"`, frameOf(item.leaf))).join('')}</mask>`)
    emojiMask = ` mask="url(#${id})"`
  }
  // A restored emoji is put back by a nested subtraction and keeps clear of the mask.
  const emojiMarkup = shownEmoji.map(item => {
    const text = emojiText(item, '', frameOf(item.leaf))
    return emojiMask && !item.restored ? `<g${emojiMask}>${text}</g>` : text
  }).join('')
  const clipped = `<g clip-path="url(#${clipId})"><g${emojiMask}>${body}</g>${emojiMarkup}${slotsMarkup}</g>`
  return { defs: defs.length ? `<defs>${defs.join('')}</defs>` : '', body: `${backgroundRect}${clipped}`, background: back ?? '', width, padding: pad, span }
}

/**
 * Write a scoped drawing as one SVG document. @param {ScopeTree} drawing @param {SvgOptions} [options]
 * @returns {string}
 */
export function scopesSvg(drawing, options = {}) {
  const { defs, body, width, padding, span } = scopesMarkup(drawing, options)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-padding} ${-padding} ${span} ${span}" width="${width}" height="${width}">${defs}${body}</svg>`
}
