// @ts-check
// The other forms of the chosen component's UCV entries, for each entry that has one to put in its
// place: a character, a description, or a form no code point names, written with its identifier
// where the adapter draws such forms. The list is read once a component is asked about, the drawings
// once an entry is shown; a form that cannot be written shows only as its drawing.
import { isNode, variantOf, write } from '../core/ids.js'
import { ucvIdentifier } from '../core/forms.js'
import { marksOf } from '../core/marks.js'
import { loadUcvIndex, loadUcvOutlines } from './ucv.js'

/** The descriptions a selected character is read through, for its component occurrences: the
 * editor's splits and, once the search finishes, each recursive expansion without the host's
 * trailing marks, which the chooser restores after replacing the component.
 * @param {import('./editor.svelte.js').Editor} editor */
export function decompositionChoices(editor) {
  const search = editor.alternatives
  if (search.loading) return editor.splits
  const marks = marksOf(editor.picked ?? null)
  const expanded = search.found.filter(item => item.operation === 'expand').map(item =>
    marks && marksOf(item.tree).endsWith(marks) ? item.text.slice(0, -marks.length) : item.text)
  return [...editor.splits, ...expanded]
}

/** @param {() => import('./editor.svelte.js').Editor} of the editor @param {() => boolean} [wanted] whether the forms are asked for */
export function createUnifiable(of, wanted = () => true) {
  const targets = () => {
    if (!wanted()) return []
    const editor = of(), picked = editor.picked
    if (typeof picked === 'string') return [picked]
    return isNode(picked) ? editor.merges : []
  }
  let ucv = $state.raw(/** @type {import('../core/ucv.js').UcvIndex | null} */ (null))
  let outlines = $state.raw(/** @type {Record<string, string> | null} */ (null))
  $effect(() => { if (targets().length && !ucv) loadUcvIndex().then(index => { ucv = index }, () => {}) })
  const offered = $derived.by(() => {
    const parts = targets()
    if (!ucv || !parts.length) return []
    const editor = of(), picked = editor.picked
    const current = typeof picked === 'string' ? picked : isNode(picked) ? write(picked) : ''
    // A component that is the whole text takes no identifier: only a description carries one.
    const named = Boolean(editor.adapter.formed) && (editor.chosen?.length ?? 0) > 0
    /** @type {Map<string, { id: string, kind: import('../core/ucv.js').UcvEntry['kind'], level?: number, jis?: string, hydcd?: string, annexS?: string, unified?: string[], unifiedMore?: boolean, forms: Array<{ glyph: string, text?: string, write: string | null }> }>} */
    const seen = new Map()
    for (const part of parts) {
      // A variant identifier after the component names one of its forms; the entries are the component's.
      const base = variantOf(part).base
      for (const entry of ucv.formsOf(base)) {
        if (seen.has(entry.id)) continue
        const unifiable = entry.kind === 'unifiable'
        const forms = entry.forms.map((form, at) => {
          const text = form.text && !form.text.includes('⬚') ? form.text : undefined
          const id = text || !named || !unifiable ? null : ucvIdentifier(entry.id, at + 1, entry.forms.length)
          return { ...form, write: text ?? (id ? base + id : null) }
        }).filter(form => form.write !== current)
        if (forms.some(form => form.write)) {
          seen.set(entry.id, {
            id: entry.id, kind: entry.kind, level: entry.level,
            jis: entry.jis, hydcd: entry.hydcd, annexS: entry.annexS,
            unified: entry.unified?.slice(0, 6), unifiedMore: entry.unifiedMore || (entry.unified?.length ?? 0) > 6,
            forms,
          })
        }
      }
    }
    return [...seen.values()]
  })
  $effect(() => { if (offered.length && !outlines) loadUcvOutlines().then(found => { outlines = found }, () => {}) })
  const entries = $derived(offered.map(entry => ({ ...entry, forms: entry.forms.filter(form => form.write || outlines?.[form.glyph]) })))
  return {
    get entries() { return entries },
    get outlines() { return outlines },
  }
}
