import { isNode, partAt } from '../core/ids.js'
// A private drag type keeps moves within the editor separate from text copied from a palette.
export const PART_DRAG = 'application/x-ids-part'
/** @param {number[]} from @param {number[]} to */
export const siblings = (from, to) => from.length > 0 && from.length === to.length && from.at(-1) !== to.at(-1) && from.slice(0, -1).every((n, i) => n === to[i])
/** Whether `path` names the part at `of` or one below it. @param {number[]} path @param {number[]} of */
export const within = (path, of) => path.length >= of.length && of.every((n, i) => path[i] === n)
/** Whether two parts may exchange places: both sit below the root and neither holds the other.
 * @param {number[]} from @param {number[]} to */
export const swappable = (from, to) => from.length > 0 && to.length > 0 && !within(from, to) && !within(to, from)
/** Whether `part` contains no filled components (only empty slots). @param {import('../core/ids.js').Part} part @returns {boolean} */
function isAllEmpty(part) {
  if (part === null || part === undefined) return true
  return isNode(part) && part.parts.every(isAllEmpty)
}
/** Whether `from` sits strictly inside `to`, so dropping `from` on `to` replaces `to` with `from`.
 * @param {number[]} from @param {number[]} to */
export const promotable = (from, to) => from.length > to.length && to.every((n, i) => from[i] === n)
/** Whether `from` is a filled descendant of `to` and every sibling branch that promotion would discard is empty.
 * @param {import('../core/ids.js').Part} tree @param {number[]} from @param {number[]} to */
export function onlyFilledDescendant(tree, from, to) {
  if (!promotable(from, to)) return false
  const part = partAt(tree, from)
  if (part === null || part === undefined) return false
  for (let depth = to.length; depth < from.length; depth++) {
    const parent = partAt(tree, from.slice(0, depth))
    if (!isNode(parent)) return false
    for (let i = 0; i < parent.parts.length; i++) {
      if (i !== from[depth] && !isAllEmpty(parent.parts[i])) return false
    }
  }
  return true
}
/** The drag/drop action when moving `from` onto `to` in `tree`, or null if no action applies.
 * Dropping onto an empty sibling swaps into the slot; dropping onto a filled sibling reorders;
 * dropping onto a disjoint branch swaps; dropping onto an ancestor promotes when no filled siblings would be discarded.
 * @param {import('../core/ids.js').Part} tree @param {number[]} from @param {number[]} to
 * @returns {'reorder' | 'swap' | 'promote' | null} */
export function dropAction(tree, from, to) {
  if (siblings(from, to)) return partAt(tree, to) === null ? 'swap' : 'reorder'
  if (swappable(from, to)) return 'swap'
  if (onlyFilledDescendant(tree, from, to)) return 'promote'
  return null
}
/** Follow a path as a descendant `from` replaces its ancestor `to`, or null if discarded.
 * @param {number[]} path @param {number[]} from @param {number[]} to @returns {number[] | null} */
export function remapPromotePath(path, from, to) {
  if (within(path, from)) return [...to, ...path.slice(from.length)]
  if (within(path, to)) return null
  return path
}
/** A neighboring sibling, or null at the edge. @param {import('../core/ids.js').Part} tree @param {number[]} path @param {number} step */
export function neighbor(tree, path, step) {
  if (!path.length) return null
  const parent = partAt(tree, path.slice(0, -1)), index = path[path.length - 1] + step
  return isNode(parent) && index >= 0 && index < parent.parts.length ? [...path.slice(0, -1), index] : null
}
/** Follow a path as siblings move, including paths below a moved subtree. @param {number[]} path @param {number[]} from @param {number[]} to */
export function remapSiblingPath(path, from, to) {
  const depth = from.length - 1
  if (!siblings(from, to) || path.length <= depth || from.slice(0, depth).some((n, i) => path[i] !== n)) return path
  const start = from[depth], end = to[depth], current = path[depth]
  const index = current === start ? end : start < end && current > start && current <= end ? current - 1 : start > end && current >= end && current < start ? current + 1 : current
  return [...path.slice(0, depth), index, ...path.slice(depth + 1)]
}
/** Follow a path as two parts exchange places, including paths inside either of their parts. @param {number[]} path @param {number[]} from @param {number[]} to */
export function remapSwapPath(path, from, to) {
  if (within(path, from)) return [...to, ...path.slice(from.length)]
  if (within(path, to)) return [...from, ...path.slice(to.length)]
  return path
}
