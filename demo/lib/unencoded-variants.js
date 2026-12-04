// Helpers for rendering all font variants and positional host cuts of an unencoded component
// from `custom-forms.json.gz` (`forms[style][key]` and `hosts[style][key][place]`).

const ASCENT = 880
const QUANT = 4
/** @type {WeakMap<any[][][], { d: string, view: string } | null>} */
const outlineCache = new WeakMap()

/** @param {string} text @returns {[string, number][]} */
function commands(text) {
  /** @type {[string, number][]} */
  const out = []
  for (const [, op, n] of text.matchAll(/([MLQC])(\d*)/g)) out.push([op, op === 'C' ? 3 : op === 'Q' ? Number(n) : 1])
  return out
}

/** @param {string} text @returns {Uint8Array} */
function bytes(text) {
  const raw = atob(text)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/**
 * Convert an unpacked form outline `g` (`[[[ops, coords], ...]]`, y up) to an SVG path `d` and
 * a padded square `viewBox`.
 * @param {any[][][]} groups
 * @returns {{ d: string, view: string } | null}
 */
export function formOutlineSvg(groups) {
  if (!Array.isArray(groups) || !groups.length) return null
  if (outlineCache.has(groups)) return outlineCache.get(groups) ?? null
  const parts = []
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const touch = (/** @type {number} */ x, /** @type {number} */ y) => {
    if (x < x0) x0 = x
    if (y < y0) y0 = y
    if (x > x1) x1 = x
    if (y > y1) y1 = y
  }
  for (const group of groups) {
    for (const [ops, coords] of group) {
      let at = 0
      for (const [op, count] of commands(ops)) {
        if (op === 'M' || op === 'L') {
          const x = coords[at++], y = ASCENT - coords[at++]
          touch(x, y)
          parts.push(`${op}${x.toFixed(1)} ${y.toFixed(1)}`)
        } else if (op === 'C') {
          const c = []
          for (let k = 0; k < 3; k++) {
            const x = coords[at++], y = ASCENT - coords[at++]
            touch(x, y)
            c.push(`${x.toFixed(1)} ${y.toFixed(1)}`)
          }
          parts.push(`C${c.join(' ')}`)
        } else if (op === 'Q') {
          const pts = []
          for (let k = 0; k < count; k++) {
            const x = coords[at++], y = ASCENT - coords[at++]
            touch(x, y)
            pts.push([x, y])
          }
          if (pts.length === 2) {
            parts.push(`Q${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)} ${pts[1][0].toFixed(1)} ${pts[1][1].toFixed(1)}`)
          } else {
            for (let k = 0; k < pts.length - 1; k++) {
              const p0 = pts[k]
              const p1 = k === pts.length - 2 ? pts[k + 1] : [(pts[k][0] + pts[k + 1][0]) / 2, (pts[k][1] + pts[k + 1][1]) / 2]
              parts.push(`Q${p0[0].toFixed(1)} ${p0[1].toFixed(1)} ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`)
            }
          }
        }
      }
      parts.push('Z')
    }
  }
  if (!parts.length || !Number.isFinite(x0)) {
    outlineCache.set(groups, null)
    return null
  }
  const side = Math.max(x1 - x0, y1 - y0, 120) * 1.18
  const view = `${((x0 + x1 - side) / 2).toFixed(1)} ${((y0 + y1 - side) / 2).toFixed(1)} ${side.toFixed(1)} ${side.toFixed(1)}`
  const result = { d: parts.join(''), view }
  outlineCache.set(groups, result)
  return result
}

/**
 * Convert a packed host cut `p` (`[[ops, lightB64, deltaB64], ...]`, quant=4, y up) to an SVG path
 * `d` and a padded square `viewBox`.
 * @param {[string, string, string][]} packed
 * @returns {{ d: string, view: string } | null}
 */
export function packedCutSvg(packed) {
  if (!Array.isArray(packed) || !packed.length) return null
  const unpacked = []
  for (const [ops, lightB64] of packed) {
    const raw = bytes(lightB64)
    const lo = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength >> 1)
    const coords = new Array(lo.length)
    for (let i = 0; i < lo.length; i++) coords[i] = lo[i] / QUANT
    unpacked.push([ops, coords])
  }
  return formOutlineSvg([unpacked])
}

/**
 * Collect positional host cuts for a row across Sans and Serif from `custom-forms.json.gz`.
 * @param {string[]} names
 * @param {{ hosts?: Record<string, Record<string, Record<string, { h: string, c?: { p?: [string, string, string][] } | null }[]>>> } | null} cutForms
 * @returns {{ style: 'sans' | 'serif', place: string, host: string, svg: { d: string, view: string } }[]}
 */
export function positionalCutsOf(names, cutForms) {
  if (!cutForms?.hosts) return []
  /** @type {{ style: 'sans' | 'serif', place: string, host: string, svg: { d: string, view: string } }[]} */
  const out = []
  const seen = new Set()
  for (const style of /** @type {const} */ (['sans', 'serif'])) {
    const byKey = cutForms.hosts[style]
    if (!byKey) continue
    for (const name of names) {
      const canonical = byKey[name] ? name : cutForms.aliases?.[name]
      const byPlace = canonical ? byKey[canonical] : null
      if (!byPlace) continue
      for (const [place, rows] of Object.entries(byPlace)) {
        for (const entry of rows) {
          const id = `${style}\0${place}\0${entry.h}`
          if (seen.has(id) || !entry.c?.p) continue
          const svg = packedCutSvg(entry.c.p)
          if (!svg) continue
          seen.add(id)
          out.push({ style, place, host: entry.h, svg })
        }
      }
    }
  }
  return out
}
