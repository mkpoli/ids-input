// @ts-check
// A GlyphWiki glyph can place an older revision of another glyph (`u5ddf-j@3`). The present glyph
// of that name may since have been drawn anew as another form.
import { glyphOf, sameStrokes } from './variant-descriptions.mjs'

/** @typedef {{ related: string, data: string }} Glyph */

/** The references a row places, with their revisions. @param {string} data @returns {string[]} */
export const referencesOf = data => data.split('$').map(row => row.split(':')).filter(fields => fields[0] === '99' && fields.length > 7).map(fields => fields[7])

/**
 * The present glyph a reference is drawn as: the glyph of its name where that still has the
 * revision's form, else the glyph the revision was only another name of. A revision whose form no
 * present glyph has by name is read as the glyph of its name.
 * @param {Map<string, Glyph>} glyphs The present glyphs. @param {Map<string, string>} revisions Rows by `name@revision`.
 * @returns {(reference: string) => string}
 */
export function createFollower(glyphs, revisions) {
  const rowOf = (/** @type {string} */ reference) => revisions.get(reference) ?? glyphs.get(glyphOf(reference))?.data ?? ''
  /** @type {Map<string, { code: string, points: number[] }[]>} */
  const drawn = new Map()
  /** The strokes of a reference, every older revision inside it as it was. @param {string} reference @returns {{ code: string, points: number[] }[]} */
  const strokes = (reference, depth = 0) => {
    const known = drawn.get(reference)
    if (known) return known
    if (depth > 12) return []
    const all = rowOf(reference).split('$').flatMap(row => {
      const fields = row.split(':')
      if (fields[0] === '99' && fields.length > 7) {
        const [x1, y1, x2, y2] = fields.slice(3, 7).map(Number)
        return strokes(fields[7], depth + 1).map(({ code, points }) => ({ code, points: points.map((value, at) => at % 2 ? y1 + value * (y2 - y1) / 200 : x1 + value * (x2 - x1) / 200) }))
      }
      return fields[0] !== '0' && fields.length > 6 ? [{ code: fields.slice(0, 3).join(':'), points: fields.slice(3).map(value => Number(value) || 0) }] : []
    })
    drawn.set(reference, all)
    return all
  }
  /** The strokes' ends once the glyph is fitted to one square. @param {string} reference */
  const fitted = reference => {
    const all = strokes(reference)
    const xs = all.flatMap(({ points }) => points.filter((_, at) => at % 2 === 0)), ys = all.flatMap(({ points }) => points.filter((_, at) => at % 2))
    const left = Math.min(...xs), top = Math.min(...ys), w = Math.max(Math.max(...xs) - left, 1), h = Math.max(Math.max(...ys) - top, 1)
    return all.map(({ code, points }) => ({ code, ends: [points[0], points[1], points[points.length - 2], points[points.length - 1]].map((value, at) => at % 2 ? (value - top) / h : (value - left) / w) }))
  }
  /** @param {string} a @param {string} b */
  const same = (a, b) => rowOf(a) === rowOf(b) || sameStrokes(fitted(a), fitted(b))

  /** The present glyph a revision is only another name of, or null. @param {string} reference @param {string[]} seen @returns {string | null} */
  const another = (reference, seen = []) => {
    const fields = rowOf(reference).split(':')
    if (rowOf(reference).includes('$') || fields[0] !== '99' || fields.slice(3, 7).join(':') !== '0:0:200:200') return null
    const inner = fields[7]
    if (seen.includes(inner)) return null
    if (glyphs.has(glyphOf(inner)) && (!revisions.has(inner) || same(inner, glyphOf(inner)))) return glyphOf(inner)
    return revisions.has(inner) ? another(inner, [...seen, inner]) : null
  }

  /** @type {Map<string, string>} */
  const followed = new Map()
  return reference => {
    const present = glyphOf(reference)
    if (!revisions.has(reference)) return present
    let found = followed.get(reference)
    if (!found) {
      const other = glyphs.has(present) && same(reference, present) ? null : another(reference)
      followed.set(reference, found = other && !(glyphs.has(present) && same(other, present)) ? other : present)
    }
    return found
  }
}
