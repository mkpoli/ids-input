<script>
  import { tick, untrack } from 'svelte'
  import { tint } from './tokens.js'
  import { watchFallback } from './fallback-font.js'
  import IdsInlineEdit from './IdsInlineEdit.svelte'
  import { PART_DRAG, dropAction, within, neighbor } from './part-drag.js'
  // The tree of `editor`'s description as boxes laid out as the operators place their parts: a row, a
  // column, the second part inside a single host, or one over the other. Compound enclosure hosts
  // get separate panels so their descendants stay visible. A click chooses a part; a double click or
  // Enter on a focused box edits it in place; a part dragged from a palette, a tree or a search is
  // put where it is dropped, and a part of the tree
  // dropped beside a sibling moves there or on any other part switches places with it; the context
  // menu (right click, the Menu key or Shift+F10) splits or swaps with any operator, clears, removes a
  // level or copies that part's sequence. An empty slot shows as ⬚. A component with other forms
  // has a button that lists them, each as the preview draws it, and the menu lists them too: the
  // variation sequences the preview draws and, with `variations`, the forms of the IRG component
  // variation entries it belongs to: another character or a description, or, where the adapter
  // draws them (`formed`), a form no code point names, written with its variant identifier (壬q0012).
  import { OPERATOR_GROUPS, customsOf, isCustom, isJurchen, isNode, isSpace, parse, partAt, paths, samePath, write } from '../core/ids.js'
  import { codePoints, variationBase, variationOf, variationSelector, withVariation } from '../core/variation.js'
  import IdsVariationFamily from './IdsVariationFamily.svelte'
  import { placeAt } from '../core/positional.js'
  import { rateFormsOfPart, formSpelling, readFormSpelling, ucv7FamiliesFor, ucv408FamilyFor, variationFamiliesOfPart } from '../core/variation-families.js'
  import { marksOf, withMarks } from '../core/marks.js'
  import { decompositionChoices } from './unifiable.svelte.js'
  import { occurrenceChoices } from '../core/ucv-choice.js'
  import { partChoices } from '../core/ucv-parts.js'
  import { componentForms, drawnForm, bundledIvsForm } from '../core/forms.js'
  import { loadUcvIndex } from './ucv.js'
  import IdsPartIcon from './IdsPartIcon.svelte'
  import OperatorIcon from './OperatorIcon.svelte'
  import { shortcut } from './shortcut.js'
  import { nodeLayout, treeSizes } from './tree-layout.js'

  /** @typedef {import('../core/ids.js').Part} Part @typedef {import('../core/ids.js').Path} Path */
  /** `char` names the character the tree describes, where a level 2 UCV entry asks for it.
   * @type {{ editor: import('./editor.svelte.js').Editor, keyHints?: boolean, variations?: boolean, variationsHref?: ((entry: string) => string) | null, char?: string }} */
  let { editor, keyHints = true, variations = false, variationsHref = null, char = '' } = $props()
  const t = $derived(editor.t)

  const sizes = $derived(treeSizes(editor.tree))

  // The variation sequences the preview draws, by character, read once for each adapter that lists them.
  const listSequences = $derived(editor.adapter.variationSequences)
  let sequences = $state.raw(/** @type {Map<string, string[]>} */ (new Map()))
  $effect(() => {
    const list = listSequences
    sequences = new Map()
    if (!list) return
    let current = true
    /** @type {ReturnType<typeof setTimeout> | undefined} */ let timer
    // A read that fails is tried again, twice, a little later each time.
    const read = (/** @type {number[]} */ waits) => list().then(found => { if (current) sequences = found },
      () => { if (current && waits.length) timer = setTimeout(() => read(waits.slice(1)), waits[0]) })
    read([2000, 8000])
    return () => { current = false; clearTimeout(timer) }
  })
  // With `variations`, the component variation lists, read once the page is idle.
  let ucv = $state.raw(/** @type {import('../core/ucv.js').UcvIndex | null} */ (null))
  $effect(() => {
    if (!variations || ucv) return
    const read = () => loadUcvIndex().then(index => { ucv = index }, () => {})
    if (typeof requestIdleCallback === 'undefined') { const timer = setTimeout(read, 400); return () => clearTimeout(timer) }
    const handle = requestIdleCallback(read, { timeout: 3000 })
    return () => cancelIdleCallback(handle)
  })
  /** What a component can be written as, its character first. None where it has no other form. A
   * component that is the whole text takes no variant identifier, which only a description carries.
   * @param {Part | undefined} part @param {Path} path */
  function formsOf(part, path) {
    const existing = componentForms(isNode(part) ? rateFormsOfPart(part)[0]?.host : part, { sequences, ucv, variants: Boolean(editor.adapter.formed) && path.length > 0 })
    if (!ucv) return existing
    const forms = typeof part === 'string' ? existing.filter(form => !form.unifiable) : [...existing]
    const seen = new Set(forms.map(form => form.write))
    for (const form of typeof part === 'string' ? occurrenceForms(part, path) : framedForms(path)) {
      if (seen.has(form.write) || (unnamed(form.write) && drawable.get(form.write) !== true)) continue
      seen.add(form.write)
      forms.push(form)
    }
    return forms
  }
  /** The forms a part takes where it stands in the frame of a UCV entry's forms: the 里 of
   * ⿱⿰里犬灬, or the ⿴囗丷 of ⿻木⿴囗丷 written back as 日. @param {Path} path */
  function framedForms(path) {
    if (!ucv || editor.tree == null) return []
    return partChoices(editor.tree, path, char || null)
      .map(choice => ({ write: choice.to, glyph: '', entry: choice.entry, unifiable: true, kind: /** @type {const} */ ('sibling') }))
  }
  /** The forms of the UCV entries met inside the component's decompositions, and its frame forms.
   * @param {Part | undefined} part @param {Path} path */
  function occurrenceForms(part, path) {
    if (!ucv || typeof part !== 'string') return []
    const families = familiesOf(part, path)
    const hasSilkFamily = families.some(f => f.occurrence?.kind === 'silk')
    const hasYaoFamily = families.some(f => f.occurrence?.kind === 'yao')
    const hasHuFamily = families.some(f => f.occurrence?.kind === 'hu')
    return [...framedForms(path), ...occurrenceChoices(ucv, variationOf(part), editor.chosen && samePath(editor.chosen, path) ? decompositionChoices(editor) : [])
      .flatMap(entry => entry.forms.map(form => ({ write: form.write, glyph: form.glyph, entry: entry.id, unifiable: true, kind: /** @type {const} */ ('sibling') })))]
      .filter(form => !(hasSilkFamily && form.entry === '46') && !(hasYaoFamily && form.entry === '129') && !(hasHuFamily && form.entry === '7'))
  }
  // A form with a component no code point names is offered once the face is known to draw that
  // component as itself; a form it cannot draw, or draws only by a stand-in, is left out.
  const unnamed = (/** @type {string} */ text) => /[{&#㇯]/.test(text)
  let drawable = $state.raw(/** @type {Map<string, boolean>} */ (new Map()))
  // The answers belong to the adapter that gave them: another adapter is asked again.
  let drawer = $state.raw(/** @type {unknown} */ (null))
  $effect(() => {
    const adapter = editor.adapter
    if (untrack(() => drawer) !== adapter) { drawer = adapter; drawable = new Map() }
  })
  $effect(() => {
    // A part's own frame forms decide whether its button shows, so they are asked about before any menu opens.
    const tree = editor.tree
    const framed = !ucv || tree == null ? [] : paths(tree).flatMap(path => partChoices(tree, path, char || null).map(choice => choice.to))
    const listed = menu ? occurrenceForms(menuPart, menu.path).map(form => form.write) : []
    const texts = [...new Set([...framed, ...listed])].filter(text => unnamed(text) && !untrack(() => drawable.has(text)))
    if (!texts.length) return
    const adapter = editor.adapter
    const ask = adapter.drawable
    Promise.all(texts.map(text => ask ? ask(text).then(swap => !swap.approximate?.length && !customsOf(parse(swap.text, { open: true }).tree ?? null).length, () => null) : false))
      // A failed answer is not kept, so the form is asked about again when the menu next opens; an
      // answer that comes after the adapter changed is dropped.
      .then(found => {
        if (adapter !== editor.adapter) return
        drawable = new Map([...drawable, ...texts.flatMap((text, i) => found[i] === null ? [] : [/** @type {[string, boolean]} */ ([text, found[i]])])])
      })
  })
  /** @param {Part | undefined} part @param {Path | undefined} [path] */
  const familiesOf = (part, path) => variationFamiliesOfPart(part, editor.adapter.variationFamilies, { place: path ? placeAt(editor.tree, path) : null })
  /** @param {Part | undefined} part @param {Path | undefined} [path] */
  const familyHeight = (part, path) => familiesOf(part, path).reduce((height, group) => height + 30 + 56 * Math.ceil(group.forms.length / (group.forms.length === 3 ? 3 : 2)), 0)
  /** The forms under one heading each: the character and its variation sequences, then each entry's.
   * @param {import('../core/forms.js').ComponentForm[]} forms */
  function formGroups(forms) {
    /** @type {{ key: string, title: string | null, entry: string | null, forms: import('../core/forms.js').ComponentForm[] }[]} */
    const groups = []
    for (const form of forms) {
      const key = form.entry ? `${form.unifiable ? 'UCV' : 'NUCV'} ${form.entry}` : ''
      const group = groups.find(found => found.key === key)
      if (group) group.forms.push(form)
      else groups.push({ key, title: key || null, entry: form.entry ?? null, forms: [form] })
    }
    return groups
  }
  /** Compute the replacement Part for a UCV/IVD menu form without mutating the editor.
   * @param {import('../core/forms.js').ComponentForm} form @param {Path} path @returns {Part | null} */
  function formReplacement(form, path) {
    const part = partAt(editor.tree, path)
    if (isNode(part)) {
      if (!editor.currentTree) return null
      return form.kind === 'variant' ? withMarks(form.write, marksOf(part)) : readFormSpelling(part, form.write)
    }
    if (typeof part !== 'string') return null
    if (form.kind !== 'sibling' || variationBase(form.write) !== null) return withVariation(part, form.write)
    return withMarks(form.write, marksOf(part))
  }
  /** Write the component at `path` as `form`: a sequence keeps its marks, a sibling takes its place.
   * @param {import('../core/forms.js').ComponentForm} form @param {Path} path */
  function chooseForm(form, path) {
    const part = partAt(editor.tree, path)
    // The form already written is left as it is, with no step to undo.
    if (isNode(part)) {
      if (!editor.currentTree) return
      const replacement = form.kind === 'variant' ? withMarks(form.write, marksOf(part)) : readFormSpelling(part, form.write)
      if (replacement !== null) editor.put(replacement, path)
      return
    }
    if (typeof part !== 'string') return
    const spelling = variationOf(part)
    if ((bundledIvsForm(spelling) ?? spelling) === form.write) return
    if ((form.kind === 'plain' || form.kind === 'sequence') && editor.vary(form.write, path)) return
    // A component is put as it is written: the editor's own reading would take the letters of a
    // variant identifier for typed operators.
    if (form.kind !== 'sibling' || variationBase(form.write) !== null) { editor.put(withVariation(part, form.write), path); return }
    const read = parse(form.write, { open: true })
    if (!read.problem && read.tree !== null && read.tree !== undefined) editor.put(/** @type {Part} */ (withMarks(read.tree, marksOf(part))), path)
  }
  /** What a form's button says: its code points or its description, and the entry that lists it. @param {import('../core/forms.js').ComponentForm} form */
  const formTitle = form => [variationBase(form.write) !== null ? codePoints(form.write) : form.write, form.entry ? `${form.unifiable ? 'UCV' : 'NUCV'} ${form.entry}` : ''].filter(Boolean).join(' · ')
  /** Whether the component is written as one of its forms: with a variation selector, or with the
   * identifier of an entry form the preview draws. @param {Part} part */
  const varied = part => typeof part === 'string' && (variationBase(part) !== null ? variationOf(part) !== variationBase(part)
    : Boolean(ucv && editor.adapter.formed && drawnForm(ucv, part)))
  /** @param {Path} path */
  const key = path => path.join('.')

  // Dropping a part on a box: beside a sibling it moves there, on any other part the two switch places.
  // Both stay plain values, so a dragover that lands on the same box costs no render.
  /** @typedef {'reorder' | 'swap' | 'promote' | 'copy'} DropKind */
  let overPath = $state(/** @type {string | null} */ (null))
  let overAction = $state(/** @type {DropKind | null} */ (null))
  /** @param {Path} path */
  const overKind = path => overPath === key(path) ? overAction : null
  /** @type {{ path: Path, tree: Part } | null} */ let dragging = $state.raw(null)
  /** @param {DragEvent} event @param {Path} path */
  function startDrag(event, path) {
    if (editor.disabled || !path.length || !event.dataTransfer) return
    dragging = { path, tree: editor.tree }
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(PART_DRAG, '1')
    event.stopPropagation()
  }
  function endDrag() { dragging = null; overPath = null; overAction = null }

  /** @param {Path} from @param {Path} to @param {'reorder' | 'swap' | 'promote'} action */
  function performDrop(from, to, action) {
    if (action === 'reorder') editor.reorder(from, to)
    else if (action === 'swap') editor.swap(from, to)
    else editor.promote(from, to)
  }

  /** @param {DragEvent} event @param {Path} path */
  function dragover(event, path) {
    if (editor.disabled || !event.dataTransfer) return
    if (event.dataTransfer.types.includes(PART_DRAG)) {
      if (!dragging || dragging.tree !== editor.tree) return
      if (within(path, dragging.path)) { event.stopPropagation(); overPath = null; overAction = null; return }
      const action = dropAction(editor.tree, dragging.path, path)
      if (!action) return
      event.preventDefault(); event.stopPropagation()
      event.dataTransfer.dropEffect = 'move'
      overPath = key(path); overAction = action
      return
    }
    if (!event.dataTransfer.types.includes('text/plain')) return
    event.preventDefault(); event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
    overPath = key(path); overAction = 'copy'
  }
  /** @param {DragEvent} event @param {Path} path */
  function drop(event, path) {
    overPath = null; overAction = null
    if (event.dataTransfer?.types.includes(PART_DRAG)) {
      if (!dragging || dragging.tree !== editor.tree) return
      if (within(path, dragging.path)) { event.stopPropagation(); dragging = null; return }
      const from = dragging.path, action = dropAction(editor.tree, from, path)
      dragging = null
      if (!action) return
      event.preventDefault(); event.stopPropagation()
      performDrop(from, path, action)
      return
    }
    const raw = event.dataTransfer?.getData('text/plain') ?? ''
    const given = isSpace(raw) || (raw && !parse(raw, { open: true }).problem) ? raw : raw.trim()
    if (!given) return
    event.preventDefault(); event.stopPropagation()
    editor.take(given, path)
  }

  // Lifting a box with the space bar: the keyboard way to switch a part with one in another branch.
  // Space lifts the focused box, Space again on another box places it, Escape lets it go.
  /** @type {{ path: Path, tree: Part } | null} */ let carry = $state.raw(null)
  $effect(() => {
    const tree = editor.tree
    untrack(() => { if (carry && carry.tree !== tree) carry = null })
  })
  // Escape lets a lifted box go. The character card takes the first Escape (keydown) to close
  // itself, so the release is read on keyup, where nothing has stopped the event.
  $effect(() => {
    /** @param {KeyboardEvent} event */
    const release = event => { if (event.key === 'Escape' && carry) carry = null }
    window.addEventListener('keyup', release)
    return () => window.removeEventListener('keyup', release)
  })
  /** @param {Path} to */
  function placeCarry(to) {
    const held = carry
    if (!held || held.tree !== editor.tree) { carry = null; return }
    const action = dropAction(editor.tree, held.path, to)
    if (!action) return
    carry = null
    performDrop(held.path, to, action)
    editor.focusChosen(rootEl)
  }

  // A finger drag: touch fires no dragstart, so the same move and switch are tracked by pointer.
  // The first movement past a few pixels starts it, so a tap still chooses the box.
  /** @type {{ path: Path, pointer: number, x: number, y: number, moved: boolean } | null} */ let touch = null
  /** @type {{ text: string, x: number, y: number } | null} */ let ghost = $state(null)
  // A drag that ends on a box can still be followed by a click; the next one is the drag's, not a choice.
  let swallowed = false

  /** @param {PointerEvent} event */
  function touchDown(event) {
    if (touch || event.pointerType !== 'touch' || editor.disabled) return
    if (/** @type {HTMLElement} */ (event.target).closest('.ids-forms-toggle')) return
    const box = /** @type {HTMLElement} */ (event.target).closest('[data-hover-path]')
    if (!(box instanceof HTMLElement) || !rootEl?.contains(box) || box.closest('.inline-edit,input,textarea')) return
    const written = box.getAttribute('data-hover-path') ?? ''
    const path = written === '' ? [] : written.split('.').map(Number)
    if (!path.length) return
    touch = { path, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
  }

  /** @param {PointerEvent} event */
  function touchMove(event) {
    if (!touch || event.pointerId !== touch.pointer) return
    if (!touch.moved) {
      if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 8) return
      touch.moved = true
      swallowed = true
      dragging = { path: touch.path, tree: editor.tree }
      ghost = { text: editor.sequenceAt(touch.path), x: event.clientX, y: event.clientY }
    } else {
      if (ghost) ghost = { ...ghost, x: event.clientX, y: event.clientY }
    }
    overAt(event.clientX, event.clientY)
  }

  /** The box under a point, as a drop target. @param {number} x @param {number} y */
  function overAt(x, y) {
    const from = dragging?.path
    if (!from) return
    const under = document.elementFromPoint(x, y)?.closest('[data-hover-path]')
    const written = under instanceof HTMLElement ? under.getAttribute('data-hover-path') : null
    if (written == null) { overPath = null; overAction = null; return }
    const path = written === '' ? [] : written.split('.').map(Number)
    const action = dropAction(editor.tree, from, path)
    if (!action) { overPath = null; overAction = null; return }
    overPath = key(path); overAction = action
  }

  /** @param {PointerEvent} event */
  function touchUp(event) {
    if (!touch || event.pointerId !== touch.pointer) return
    const from = touch.path, moved = touch.moved, landed = overPath, sameTree = dragging?.tree === editor.tree
    touch = null
    if (!moved) return
    dragging = null; overPath = null; overAction = null; ghost = null
    if (sameTree && landed != null) {
      const to = landed === '' ? [] : landed.split('.').map(Number)
      const action = dropAction(editor.tree, from, to)
      if (action) performDrop(from, to, action)
    }
    setTimeout(() => { swallowed = false }, 400)
  }

  function touchCancel() {
    if (!touch) return
    touch = null
    dragging = null; overPath = null; overAction = null; ghost = null
    setTimeout(() => { swallowed = false }, 400)
  }

  // The context menu of a part: where it opened, and for which part.
  let menu = $state(/** @type {{ path: Path, x: number, y: number, forms?: boolean } | null} */ (null))
  /** @type {HTMLElement | null} */ let menuEl = $state(null)
  /** @type {HTMLElement | null} */ let rootEl = $state(null)
  $effect(() => { if (rootEl) return watchFallback(rootEl) })
  /** @type {{ path: Path } | null} */ let editing = $state(null)
  /** The first click's target, retained if selection changes the layout before the second click. @type {string | null} */ let clickPath = null
  /** @param {Path} path */
  function editPart(path) { if (!editor.disabled) { editor.choose(path, { toggle: false }); editing = { path } } }
  /** @param {Part | undefined} part @param {Path | undefined} path */
  function resolvedMenu(part, path) {
    const spelling = formSpelling(part)
    const rawForms = path ? formsOf(part, path) : []
    const baseFamilies = familiesOf(part, path)
    const hasHuFamily = baseFamilies.some(f => f.occurrence?.kind === 'hu')
    const ucv408 = rawForms.find(form => form.entry === '408')
    const ucv7Raw = hasHuFamily ? [] : rawForms.filter(form => form.entry === '7')
    const sequences = rawForms.filter(form => form.kind === 'sequence').map(form => form.write)
    const ucv7Grid = spelling && !hasHuFamily ? ucv7FamiliesFor(spelling, ucv7Raw, sequences) : { families: [], absorbed: new Set() }
    const families = [
      ...baseFamilies,
      ...ucv7Grid.families,
      ...(ucv408 && spelling ? [ucv408FamilyFor(spelling, ucv408.write)] : []),
    ]
    const filtered = rawForms.filter(form =>
      !(ucv408 && form.entry === '408')
      && !((hasHuFamily || ucv7Grid.families.length > 0) && form.entry === '7')
      && !(ucv7Grid.absorbed.has(form.write))
    )
    const hasRemainingOwn = filtered.some(form => !form.entry && form.kind !== 'plain')
    const forms = ucv7Grid.absorbed.size && !hasRemainingOwn
      ? filtered.filter(form => !(!form.entry && form.kind === 'plain'))
      : filtered
    return { families, forms }
  }
  /** @param {readonly VariationFamily[]} families */
  function familiesHeight(families) {
    return families.reduce((sum, family) => sum + 40 + Math.ceil(family.forms.length / (family.forms.length === 4 ? 2 : 3)) * 58, 0)
  }
  /** @param {Path} path @param {number} x @param {number} y */
  function openMenu(path, x, y) {
    if (editor.disabled) return
    const { families, forms } = resolvedMenu(partAt(editor.tree, path), path)
    // Placed where it opened, over everything (so no scrolled or clipped box moves or cuts it), kept inside the window.
    const W = 260, H = 280 + familiesHeight(families) + formGroups(forms).reduce((sum, group) => sum + 30 + Math.ceil(group.forms.length / 6) * 42, 0)
    menu = { path, x: Math.max(8, Math.min(x, innerWidth - W - 8)), y: Math.max(8, Math.min(y, innerHeight - H - 8)) }
    editor.choose(path, { toggle: false })
    queueMicrotask(() => /** @type {HTMLElement | null | undefined} */ (menuEl?.querySelector('[role^="menuitem"]'))?.focus())
  }
  /** The variation sequences of the component at `path`, listed under its button. @param {Path} path @param {HTMLElement} anchor */
  function openForms(path, anchor) {
    if (editor.disabled) return
    const { families, forms } = resolvedMenu(partAt(editor.tree, path), path)
    const groups = formGroups(forms), r = anchor.getBoundingClientRect()
    const familyH = familiesHeight(families)
    const W = Math.max(familyH ? 248 : 0, Math.min(Math.max(...groups.map(group => group.forms.length), 3), 6) * 42 + 14)
    const H = groups.reduce((sum, group) => sum + 30 + Math.ceil(group.forms.length / 6) * 42, familyH + 10)
    menu = { path, forms: true, x: Math.max(8, Math.min(r.left, innerWidth - W - 8)), y: r.bottom + 4 + H > innerHeight - 8 ? Math.max(8, r.top - H - 4) : r.bottom + 4 }
    editor.choose(path, { toggle: false })
    queueMicrotask(() => /** @type {HTMLElement | null | undefined} */ (menuEl?.querySelector('[aria-checked="true"]') ?? menuEl?.querySelector('[role^="menuitem"]'))?.focus())
  }
  /** @param {MouseEvent} event @param {Path} path */
  function contextmenu(event, path) { event.preventDefault(); openMenu(path, event.clientX, event.clientY) }
  /** @param {KeyboardEvent} event @param {Path} path */
  function partKey(event, path) {
    if (event.key === ' ' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      if (event.repeat || editor.disabled) return
      if (carry && samePath(carry.path, path)) { carry = null; return }
      if (carry) { placeCarry(path); return }
      if (!path.length) return
      carry = { path, tree: editor.tree }
      editor.choose(path, { toggle: false })
      return
    }
    if (event.key === 'Escape' && carry) { event.preventDefault(); carry = null; return }
    if (event.key === 'Escape' && !event.isComposing && !editor.disabled && editor.chosen !== null) { event.preventDefault(); editor.choose(null); return }
    if (event.key === 'F2') { event.preventDefault(); editPart(path); return }
    if (event.key === 'Enter' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.isComposing) { event.preventDefault(); editPart(path); return }
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing && ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) {
      const next = neighbor(editor.tree, path, ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1)
      if (path.length && !editor.disabled) { event.preventDefault(); if (next) { editor.reorder(path, next); editor.focusChosen(rootEl) } }
      return
    }
    if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      event.preventDefault()
      const r = /** @type {HTMLElement} */ (event.currentTarget).getBoundingClientRect()
      openMenu(path, r.left + 8, r.bottom)
    }
  }
  async function closeMenu({ refocus = true } = {}) {
    editor.clearPreview()
    // A list opened from a component's button gives the focus back to that button.
    const path = menu?.forms ? menu.path : null
    menu = null
    if (!refocus) return
    await tick()
    const toggle = path && rootEl?.querySelector(`button.ids-forms-toggle[data-hover-path="${CSS.escape(key(path))}"]`)
    if (toggle instanceof HTMLButtonElement) toggle.focus(); else editor.focusChosen(rootEl)
  }
  /** @param {() => void} act */
  function run(act) { act(); closeMenu() }
  /** @param {KeyboardEvent} event */
  function menuKey(event) {
    const items = /** @type {HTMLElement[]} */ ([...(menuEl?.querySelectorAll('[role^="menuitem"]:not([disabled])') ?? [])])
    const at = items.indexOf(/** @type {HTMLElement} */ (document.activeElement))
    const step = /** @type {Record<string, number>} */ ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 })[event.key]
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu() }
    else if (event.key === 'Tab') closeMenu({ refocus: false })
    else if (step) { event.preventDefault(); items[(at + step + items.length) % items.length]?.focus() }
    else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); items[event.key === 'Home' ? 0 : items.length - 1]?.focus() }
  }
  const menuPart = $derived(menu ? partAt(editor.tree, menu.path) : undefined)
  const menuSpelling = $derived(formSpelling(menuPart))
  const menuChoice = $derived(bundledIvsForm(menuSpelling) ?? menuSpelling)
  const menuResolved = $derived(menu ? resolvedMenu(menuPart, menu.path) : { families: [], forms: [] })
  const menuFamilies = $derived(menuResolved.families)
  const menuForms = $derived(menuResolved.forms)
  const menuGroups = $derived(formGroups(menuForms))
  /** A click on a node's frame, away from its parts and buttons, chooses it. @param {MouseEvent} event @param {Path} path */
  function frameClick(event, path) {
    if (editor.disabled) return
    const target = /** @type {HTMLElement} */ (event.target)
    const frame = /** @type {HTMLElement} */ (event.currentTarget)
    const parts = /** @type {HTMLElement | null} */ (frame.querySelector(':scope > .ids-parts'))
    if (target.closest('button,.inline-edit') || parts?.contains(target)) return
    editor.choose(path)
  }
</script>

<svelte:window onpointerdown={event => { if (menu && !menuEl?.contains(/** @type {Node} */ (event.target))) closeMenu({ refocus: false }) }} />

{#snippet formsToggle(/** @type {Part} */ part, /** @type {Path} */ path)}
  {#if formsOf(part, path).length || familiesOf(part, path).length}
      {@const open = menu?.forms === true && samePath(menu.path, path)}
      <button type="button" class="ids-forms-toggle" class:varied={varied(part) || isNode(part)} disabled={editor.disabled} aria-haspopup="menu" aria-expanded={open}
        aria-label={t('ids.variants.label', { part: rateFormsOfPart(part)[0]?.host ?? variationBase(part) ?? formSpelling(part) })} title={t('ids.variants.label', { part: rateFormsOfPart(part)[0]?.host ?? variationBase(part) ?? formSpelling(part) })}
        data-hover-path={key(path)} ondragover={event => dragover(event, path)} ondragleave={() => { overPath = null; overAction = null }} ondrop={event => drop(event, path)}
        onkeydown={event => { if (event.key === 'Backspace' || event.key === 'Delete') event.stopPropagation() }}
        onpointerdown={event => { if (open) event.stopPropagation() }} onclick={event => { if (open) closeMenu(); else openForms(path, event.currentTarget) }}>
        <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
    {/if}
{/snippet}

{#snippet box(/** @type {Part} */ part, /** @type {Path} */ path, /** @type {{ op: string, n: number } | null} */ parent)}
  {@const selected = samePath(editor.chosen, path)}
  {#if isNode(part)}
    {@const what = parent ? t('ids.part', { part: editor.name(part.op), n: parent.n, name: editor.name(parent.op) }) : editor.name(part.op)}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="ids-node {nodeLayout(part)}" style:--tint={tint(path, true)} draggable={!editor.disabled && path.length > 0 && !(editing && samePath(editing.path, path))}
      ondragstart={event => startDrag(event, path)} ondragend={endDrag}
      title={path.length ? `${editor.name(part.op)} · ${t('ids.dragSibling')}` : undefined}
      class:dragged={dragging !== null && samePath(dragging.path, path)} class:carried={carry !== null && samePath(carry.path, path)} class:chosen={selected} class:hovered={editor.isHovered(path)} class:tinted={editor.isTinted(path)} data-drop={overKind(path) ?? undefined} data-op={part.op} data-hover-path={key(path)} class:disabled={editor.disabled} onclick={event => frameClick(event, path)}
      ondragover={event => dragover(event, path)} ondragleave={() => { overPath = null; overAction = null }} ondrop={event => drop(event, path)}>
      <div class="ids-head">
        <button type="button" class="ids-op" draggable={!editor.disabled && path.length > 0} ondragstart={event => startDrag(event, path)} ondragend={endDrag} data-path={key(path)} class:dragged={dragging !== null && samePath(dragging.path, path)} class:carried={carry !== null && samePath(carry.path, path)} aria-pressed={selected} aria-keyshortcuts="Space" disabled={editor.disabled}
          aria-label={t('ids.node', { name: editor.name(part.op), sequence: write(part) })} title={`${part.op} ${editor.name(part.op)}${path.length ? ` · ${t('ids.dragSibling')}` : ''}`}
          onclick={() => editor.choose(path)} oncontextmenu={event => contextmenu(event, path)} onkeydown={event => partKey(event, path)}
          ondragover={event => dragover(event, path)} ondragleave={() => { overPath = null; overAction = null }} ondrop={event => drop(event, path)}><OperatorIcon op={part.op} size={16} /></button>
        {#if editing && samePath(editing.path, path)}
          {#key editing}<IdsInlineEdit {editor} {path} owner={rootEl} onclose={() => editing = null} />{/key}
        {:else}
          <span class="ids-subsequence" lang="ja" title={write(part)}>{write(part)}</span>
        {/if}
        {#if familiesOf(part, path).length || framedForms(path).length}{@render formsToggle(part, path)}{/if}
        <button type="button" class="ids-unwrap" tabindex="-1" disabled={editor.disabled} aria-label={t('ids.unwrapNode', { what })} title={t('ids.unwrapHint')}
          onclick={() => editor.remove(path)}>×</button>
      </div>
      <div class="ids-parts">
        {#each part.parts as inner, i (key([...path, i]))}
          <div class="ids-cell" data-index={i} style:flex-grow={sizes.get(inner)?.[nodeLayout(part) === 'row' ? 'width' : 'height'] ?? 1}>{@render box(inner, [...path, i], { op: part.op, n: i + 1 })}</div>
        {/each}
      </div>
    </div>
  {:else}
    {@const label = part === null ? t('ids.empty') : part === ' ' ? 'U+0020' : part === '\u3000' ? 'U+3000' : part}
    {@const vs = variationSelector(part)}
    {#if editing && samePath(editing.path, path)}
      {#key editing}<IdsInlineEdit {editor} {path} owner={rootEl} variant="leaf" onclose={() => editing = null} />{/key}
    {:else}
    <button type="button" class="ids-part" data-character={part ?? undefined} data-vs={vs?.tag} draggable={!editor.disabled && path.length > 0} ondragstart={event => startDrag(event, path)} ondragend={endDrag} style:--tint={tint(path)} class:empty={part === null} class:vs={Boolean(vs)} class:dragged={dragging !== null && samePath(dragging.path, path)} class:carried={carry !== null && samePath(carry.path, path)} class:chosen={selected} class:hovered={editor.isHovered(path)} class:tinted={editor.isTinted(path)} data-drop={overKind(path) ?? undefined} aria-pressed={selected} aria-keyshortcuts="Space"
      data-path={key(path)} data-hover-path={key(path)} disabled={editor.disabled} title={`${part === null ? label : t('ids.choose', { part })}${vs ? ` · ${vs.tag} (${vs.codePoint})` : ''}${path.length ? ` · ${t('ids.dragSibling')}` : ''}`}
      aria-label={`${parent ? t('ids.part', { part: label, n: parent.n, name: editor.name(parent.op) }) : label}${vs ? ` (${vs.tag})` : ''}`}
      onclick={() => editor.choose(path)} oncontextmenu={event => contextmenu(event, path)} onkeydown={event => partKey(event, path)}
      ondragover={event => dragover(event, path)} ondragleave={() => { overPath = null; overAction = null }} ondrop={event => drop(event, path)}>{#if part !== null && isSpace(part)}<span class="ids-space" aria-hidden="true">␣</span>{:else if part !== null && isCustom(part)}<span class="ids-custom"><IdsPartIcon sequence={part} adapter={editor.adapter} /><span class="ids-custom-name">{part}</span></span>{:else if part !== null && (bundledIvsForm(variationOf(part)) || (varied(part) && editor.adapter.icon && !(vs && isJurchen(vs.base))))}<span class="ids-form"><IdsPartIcon sequence={variationOf(part)} adapter={editor.adapter} />{part.slice(variationOf(part).length)}</span>{:else}{part ?? '⬚'}{/if}{#if vs}<span class="ids-vs-badge" aria-hidden="true">{vs.tag}</span>{/if}</button>
    {@render formsToggle(part, path)}
    {/if}
  {/if}
{/snippet}

<div class="ids-tree" class:dragging={dragging !== null} role="group" aria-label={t('ids.structure')} bind:this={rootEl}
  onpointermove={event => {
    if (touch) { touchMove(event); return }
    const target = /** @type {HTMLElement} */ (event.target).closest('[data-hover-path]')
    const path = target?.getAttribute('data-hover-path')
    editor.hover(path == null ? null : path === '' ? [] : path.split('.').map(Number))
  }} onpointerleave={() => editor.hover(null)} onpointerup={touchUp} onpointercancel={touchCancel} onpointerdown={event => {
    touchDown(event)
    const target = /** @type {HTMLElement} */ (event.target)
    if (!editor.disabled && (target === event.currentTarget || target.classList.contains('ids-tree-root'))) {
      const active = document.activeElement
      if (editing && active instanceof HTMLElement && rootEl?.contains(active)) active.blur()
      editor.choose(null)
    }
  }} onclickcapture={event => {
    if (swallowed) { swallowed = false; event.stopImmediatePropagation(); event.preventDefault(); return }
    if (event.detail !== 1) return
    const target = /** @type {HTMLElement} */ (event.target)
    clickPath = target.closest('.ids-unwrap,.ids-menu,.inline-edit,.ids-forms-toggle') ? null : target.closest('[data-hover-path]')?.getAttribute('data-hover-path') ?? null
  }} ondblclick={event => {
    if (clickPath == null) return
    const path = clickPath
    const anchor = /** @type {HTMLElement | null | undefined} */ (rootEl?.querySelector(`[data-hover-path="${CSS.escape(path)}"]`))
    if (anchor) { event.preventDefault(); editPart(path === '' ? [] : path.split('.').map(Number)) }
  }}>
  <div class="ids-tree-root">{@render box(editor.tree, [], null)}</div>
  {#if ghost}
    <div class="ids-touch-ghost" aria-hidden="true" style:left="{ghost.x}px" style:top="{ghost.y}px">{ghost.text}</div>
  {/if}
  {#if menu}
    {@const filled = menuPart !== null && menuPart !== undefined}
    <!-- svelte-ignore a11y_interactive_supports_focus -->
    <div class="ids-menu" role="menu" tabindex="-1" aria-label={t('ids.menu.label', { part: editor.sequenceAt(menu.path) })} bind:this={menuEl}
      style:left="{menu.x}px" style:top="{menu.y}px" onkeydown={menuKey} onpointerleave={() => editor.clearPreview()}>
      {#each menuFamilies as family (family.id)}<IdsVariationFamily adapter={editor.adapter} part={menuPart} {t} {family} menu {variationsHref} disabled={editor.disabled || !editor.currentTree} onreplace={replacement => { if (menu && editor.put(replacement, menu.path)) closeMenu() }} onpreview={replacement => { if (replacement !== null && menu) editor.previewReplacement(replacement, menu.path); else editor.clearPreview() }} />{/each}
      {#if menuForms.length}
        {#each menuGroups as group (group.key)}
          <p class="ids-menu-title">{#if group.entry && variationsHref}<a class="ids-menu-ucv" href={variationsHref(group.entry)} target="_blank" rel="noreferrer">{group.title}</a>{:else}{group.title ?? t('ids.variants.label', { part: menuForms[0].write })}{/if}</p>
          <div class="ids-menu-forms" data-forms={group.key || 'own'}>
            {#each group.forms as form (form.write)}
              {@const formVs = variationSelector(form.write)}
              <button type="button" role="menuitemradio" class="ids-menu-form" class:has-vs={Boolean(formVs)} data-form={form.write} data-vs={formVs?.tag} aria-checked={menuChoice === form.write} title={formTitle(form)} aria-label={formTitle(form)}
                onpointerenter={() => { const rep = menu ? formReplacement(form, menu.path) : null; if (rep !== null && menu) editor.previewReplacement(rep, menu.path) }}
                onpointerleave={() => editor.clearPreview()}
                onfocus={() => { const rep = menu ? formReplacement(form, menu.path) : null; if (rep !== null && menu) editor.previewReplacement(rep, menu.path) }}
                onblur={() => editor.clearPreview()}
                onclick={() => run(() => chooseForm(form, /** @type {Path} */ (menu?.path)))}><IdsPartIcon sequence={form.write} adapter={editor.adapter} />{#if formVs}<span class="ids-menu-vs" aria-hidden="true">{formVs.tag}</span>{/if}</button>
            {/each}
          </div>
        {/each}
      {/if}
      {#if !menu.forms}
      {#if menuForms.length}<div class="ids-menu-sep" role="separator"></div>{/if}
      <p class="ids-menu-title">{isNode(menuPart) ? t('ids.menu.swap') : t('ids.menu.split')}</p>
      <div class="ids-menu-ops">
        {#each OPERATOR_GROUPS.flatMap(group => group.ops) as op (op)}
          <button type="button" role="menuitem" class="ids-menu-op" title={editor.name(op)} aria-label={editor.name(op)}
            onclick={() => run(() => editor.operator(op, /** @type {Path} */ (menu?.path)))}><OperatorIcon {op} size={18} /></button>
        {/each}
      </div>
      <div class="ids-menu-sep" role="separator"></div>
      <button type="button" role="menuitem" class="ids-menu-item" disabled={!filled} onclick={() => run(() => editor.empty(menu?.path ?? null))}>
        <span>{t('ids.clear')}</span>{#if keyHints}<kbd>{shortcut('backspace')}</kbd>{/if}</button>
      <button type="button" role="menuitem" class="ids-menu-item" disabled={!isNode(menuPart)} onclick={() => run(() => editor.remove(menu?.path ?? null))}>
        <span>{t('ids.unwrap')}</span></button>
      <button type="button" role="menuitem" class="ids-menu-item" disabled={!filled}
        onclick={() => { const text = editor.sequenceAt(/** @type {Path} */ (menu?.path)); run(() => { navigator.clipboard?.writeText(text).catch(() => {}) }) }}>
        <span>{t('ids.menu.copy')}</span><span class="ids-menu-seq" lang="ja">{editor.sequenceAt(menu.path)}</span></button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .ids-tree{
    --_ink:var(--ids-ink,light-dark(#1c1c22,#ececf2));--_ink-soft:var(--ids-ink-soft,light-dark(#44444c,#c6c6ce));
    --_muted:var(--ids-muted,light-dark(#686874,#9d9daa));--_line:var(--ids-line,light-dark(#e1e1e8,#2e2e36));
    --_line-strong:var(--ids-line-strong,light-dark(#c2c2cc,#4a4a55));--_surface:var(--ids-surface,light-dark(#fff,#1b1b20));
    --_surface-subtle:var(--ids-surface-subtle,light-dark(#f6f6f9,#16161a));--_surface-selected:var(--ids-surface-selected,light-dark(#eeeef3,#26262d));
    --_accent:var(--ids-accent,light-dark(#2944c7,#8ea8ff));--_accent-light:var(--ids-accent-light,light-dark(#e9edfd,#232c4c));
    --_focus:var(--ids-focus,light-dark(#2944c7,#8ea8ff));--_fault:var(--ids-fault,light-dark(#b42318,#ff8a80));
    --_font:var(--ids-font,"IDS Numbered","IDS Strokes","IDS Seal","IDS Parts","IDS Tangut","IDS New Korean","IDS Shuishu","IDS Jurchen","IDS Operators","Noto Sans CJK JP","Noto Sans JP","Hiragino Sans","Yu Gothic","Microsoft YaHei","PingFang SC",var(--ids-glyph-fallback, var(--fallback-font, "IDS Fallback")),sans-serif);
    position:relative;display:grid;place-items:center;min-width:0;min-height:0;padding:16px;color:var(--_ink)}
  .ids-tree-root{position:relative;display:grid;width:min(100%,420px);aspect-ratio:1;min-height:0;container-type:size}
  .ids-tree-root > *{height:100%;min-height:0}
  :where(.ids-tree) button{font:inherit;color:inherit;border:1px solid var(--_line);border-radius:6px;background:var(--_surface);cursor:pointer}
  :where(.ids-tree) button:disabled{cursor:default;opacity:.55}
  :where(.ids-tree) button:focus-visible{outline:2px solid var(--_focus);outline-offset:1px}
  /* Each node scales its frame and controls to its containing cell. One em is at most
     one pixel, shrinking together with the available width and height. */
  .ids-node{position:relative;display:flex;flex-direction:column;height:100%;min-width:0;min-height:0;box-sizing:border-box;font-size:min(1px,1cqw,.6cqh);padding:24em 6em 6em;border:1.5em dashed var(--_line-strong);border-radius:10em;cursor:pointer;
    transition:border-color .12s,background-color .12s}
  .ids-node.carried,.ids-part.carried{outline:2px dashed var(--_accent);outline-offset:2px;box-shadow:0 4px 14px color-mix(in oklab,var(--_accent) 22%,transparent);transform:translateY(-1px)}
  .ids-node[draggable="true"]{cursor:grab}
  .ids-node[draggable="true"]:active{cursor:grabbing}
  .ids-node.disabled{cursor:default}
  /* A finger on a draggable box drags it rather than scrolling the tree; the root frame and gaps still scroll. */
  .ids-tree [data-hover-path]:not([data-hover-path=""]){touch-action:none}
  .ids-touch-ghost{position:fixed;z-index:60;max-width:12em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none;
    padding:4px 12px;border:1.5px solid var(--_accent);border-radius:10px;background:color-mix(in oklab,var(--_surface) 92%,transparent);backdrop-filter:blur(8px);color:var(--_ink);
    font-family:var(--_font);font-size:20px;line-height:1.3;box-shadow:0 10px 24px rgb(0 0 0 / .22);transform:translate(-50%,-50%)}
  :is(.ids-op,.ids-part)[draggable="true"]{cursor:grab}
  :is(.ids-op,.ids-part)[draggable="true"]:active{cursor:grabbing}
  .ids-node,.ids-part{transition:transform .14s ease,opacity .14s ease,border-color .14s ease,background-color .14s ease,box-shadow .14s ease}
  .ids-node.chosen{border-style:solid;border-color:var(--_accent);background:var(--_accent-light)}
  .ids-node[data-drop="reorder"]{border-style:solid;border-color:var(--_accent);box-shadow:0 0 0 2px color-mix(in oklab,var(--_accent) 24%,transparent)}
  .ids-node[data-drop="swap"]{border-style:solid;border-color:var(--_accent);background:var(--_accent-light);box-shadow:0 0 0 2px color-mix(in oklab,var(--_accent) 28%,transparent)}
  .ids-node[data-drop="copy"]{border-style:dashed;border-color:var(--_accent);background:color-mix(in oklab,var(--_accent-light) 65%,var(--_surface))}
  .ids-node[data-drop="promote"]{--_promote:light-dark(#0f766e,#5eead4);--_promote-light:light-dark(#e6f7f5,#153634);border-style:solid;border-color:var(--_promote);background:var(--_promote-light);box-shadow:0 0 0 2px color-mix(in oklab,var(--_promote) 30%,transparent)}
  .ids-node[data-drop="promote"] .ids-part.empty{opacity:.25}
  .ids-node.dragged,.ids-op.dragged,.ids-part.dragged{opacity:.35;border-style:dashed !important;transform:scale(.96)}
  .ids-head{position:absolute;top:3em;left:4em;right:4em;display:flex;justify-content:space-between;align-items:center;pointer-events:none}
  .ids-head button{pointer-events:auto;flex-shrink:0}
  .ids-subsequence{pointer-events:auto;flex:1;min-width:0;margin:0 .545em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:11em/1.4 var(--_font);color:var(--_muted)}
  .ids-op{display:grid;place-items:center;padding:1em 3em;border-width:1em;border-radius:6em;border-color:transparent;background:none}
  .ids-op:hover,.ids-op[aria-pressed="true"]{border-color:var(--_accent)}
  .ids-unwrap{padding:0 .385em;font-size:13em;line-height:1.2;border-width:.077em;border-radius:.46em;color:var(--_muted);border-color:transparent;background:none}
  .ids-unwrap:not(:disabled):hover{color:var(--_fault);border-color:var(--_fault)}
  .ids-op :global(svg){width:16em;height:16em}
  .ids-op :global(svg *){vector-effect:none}
  .ids-parts{flex:1;display:flex;gap:6em;min-width:0;min-height:0}
  .ids-cell{position:relative;flex:1;display:grid;min-width:0;min-height:0;container-type:size}
  .ids-cell:has(:global(.inline-edit)){position:relative;z-index:70}
  .row > .ids-parts{flex-direction:row}
  .column > .ids-parts,.stack > .ids-parts{flex-direction:column}
  /* An enclosure: the first part fills the box, its glyph on the closed side, and the second sits
     inside it where the operator puts it, leaving a band of the first open around it. */
  .enclosure > .ids-parts{display:grid;gap:0;grid-template-columns:min(28em,12%) minmax(0,1fr) min(28em,12%);grid-template-rows:min(28em,12%) minmax(0,1fr) min(28em,12%)}
  .enclosure > .ids-parts > .ids-cell[data-index="0"]{grid-area:1/1/4/4}
  .enclosure > .ids-parts > .ids-cell[data-index="1"]{z-index:1;margin:min(4em,2cqw,2cqh)}
  .enclosure > .ids-parts > .ids-cell[data-index="1"] > .ids-part{background:var(--_surface)}
  .enclosure > .ids-parts > .ids-cell[data-index="0"] > .ids-part{font-size:min(22px,max(0px,calc(66cqh - 3px)),max(0px,calc(66cqw - 3px)));padding:min(2px,2cqh) min(3px,2cqw)}
  [data-op="⿴"] > .ids-parts > [data-index="1"]{grid-area:2/2/3/3}
  [data-op="⿵"] > .ids-parts > [data-index="1"]{grid-area:2/2/4/3}
  [data-op="⿶"] > .ids-parts > [data-index="1"]{grid-area:1/2/3/3}
  [data-op="⿷"] > .ids-parts > [data-index="1"]{grid-area:2/2/3/4}
  [data-op="⿸"] > .ids-parts > [data-index="1"]{grid-area:2/2/4/4}
  [data-op="⿹"] > .ids-parts > [data-index="1"]{grid-area:2/1/4/3}
  [data-op="⿺"] > .ids-parts > [data-index="1"]{grid-area:1/2/3/4}
  [data-op="⿼"] > .ids-parts > [data-index="1"]{grid-area:2/1/3/3}
  [data-op="⿽"] > .ids-parts > [data-index="1"]{grid-area:1/1/3/3}
  [data-op="⿴"] > .ids-parts > [data-index="0"] > .ids-part,
  [data-op="⿸"] > .ids-parts > [data-index="0"] > .ids-part{place-items:start start}
  [data-op="⿵"] > .ids-parts > [data-index="0"] > .ids-part{place-items:start center}
  [data-op="⿶"] > .ids-parts > [data-index="0"] > .ids-part{place-items:end center}
  [data-op="⿷"] > .ids-parts > [data-index="0"] > .ids-part{place-items:center start}
  [data-op="⿼"] > .ids-parts > [data-index="0"] > .ids-part{place-items:center end}
  [data-op="⿹"] > .ids-parts > [data-index="0"] > .ids-part{place-items:start end}
  [data-op="⿺"] > .ids-parts > [data-index="0"] > .ids-part{place-items:end start}
  [data-op="⿽"] > .ids-parts > [data-index="0"] > .ids-part{place-items:end end}
  .ids-custom{display:grid;justify-items:center;gap:1px;max-width:100%;line-height:1;border-bottom:2px dotted color-mix(in oklab,var(--_accent) 70%,transparent)}
  .ids-custom-name{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:500 10px/1.2 var(--ids-ui-font,system-ui,sans-serif);color:var(--_muted)}
  .ids-part{position:relative;display:grid;place-items:center;width:100%;height:100%;min-width:0;min-height:0;box-sizing:border-box;padding:min(2px,2cqh) min(4px,2cqw);font-size:min(var(--ids-part-size,32px),max(0px,calc(66cqh - 3px)),max(0px,calc(66cqw - 3px)));line-height:1.4;overflow:hidden;
    font-family:var(--_font);color:var(--_ink);background:var(--_surface);border:min(1px,1cqw,1cqh) solid var(--_line);border-radius:min(8px,8cqw,8cqh)}
  .ids-part.vs{border-color:color-mix(in oklab,var(--_accent) 55%,var(--_line))}
  .ids-vs-badge{position:absolute;top:3px;right:3px;padding:1px 4px;border-radius:4px;background:var(--_accent-light);color:var(--_accent);
    border:1px solid color-mix(in oklab,var(--_accent) 35%,transparent);font:600 9px/1.15 var(--ids-ui-font,system-ui,sans-serif);font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none}
  /* An enclosing part keeps its VS tag in a clear corner, opposite its forms toggle where needed. */
  .enclosure > .ids-parts > .ids-cell[data-index="0"] > .ids-part > .ids-vs-badge{top:1px;right:1px;padding:0 3px;font-size:8px}
  :is([data-op="⿸"],[data-op="⿵"],[data-op="⿹"]) > .ids-parts > .ids-cell[data-index="0"] > .ids-part > .ids-vs-badge{top:auto;bottom:1px}
  :is([data-op="⿷"],[data-op="⿽"]) > .ids-parts > .ids-cell[data-index="0"] > .ids-part > .ids-vs-badge{right:auto;left:1px}
  .ids-part:not(:disabled):hover{border-color:var(--_line-strong)}
  .ids-part.empty{font-size:min(20px,max(0px,calc(66cqh - 3px)),max(0px,calc(66cqw - 3px)));color:var(--_muted);border-style:dashed;border-color:var(--_line-strong);background:transparent}
  .ids-space{color:var(--_muted);font-family:system-ui,sans-serif}
  .ids-tree-root > .ids-part{font-size:min(140px,max(0px,calc(66cqh - 3px)),max(0px,calc(66cqw - 3px)))}
  .ids-tree-root > .ids-part.empty{font-size:min(48px,max(0px,calc(66cqh - 3px)),max(0px,calc(66cqw - 3px)))}
  .ids-part.chosen{border:min(2px,2cqw,2cqh) solid var(--_accent);background:var(--_accent-light)}
  .ids-part[data-drop="reorder"]{border:min(2px,2cqw,2cqh) solid var(--_accent);box-shadow:0 0 0 2px color-mix(in oklab,var(--_accent) 24%,transparent)}
  .ids-part[data-drop="swap"]{border:min(2px,2cqw,2cqh) solid var(--_accent);background:var(--_accent-light);box-shadow:0 0 0 2px color-mix(in oklab,var(--_accent) 28%,transparent)}
  .ids-part[data-drop="copy"]{border:min(2px,2cqw,2cqh) dashed var(--_accent);background:color-mix(in oklab,var(--_accent-light) 65%,var(--_surface))}
  :is(.ids-node,.ids-part)[data-drop]::after{position:absolute;top:4px;right:4px;z-index:4;display:grid;place-items:center;min-width:18px;height:18px;padding:0 4px;border-radius:999px;
    background:var(--_accent);color:var(--_surface);font:600 11px/1 var(--ids-ui-font,system-ui,sans-serif);pointer-events:none;box-shadow:0 1px 4px rgb(0 0 0 / .22)}
  :is(.ids-node,.ids-part)[data-drop="reorder"]::after{content:"↔"}
  .column > .ids-parts > .ids-cell > :is(.ids-node,.ids-part)[data-drop="reorder"]::after,
  .stack > .ids-parts > .ids-cell > :is(.ids-node,.ids-part)[data-drop="reorder"]::after{content:"↕"}
  :is(.ids-node,.ids-part)[data-drop="swap"]::after{content:"⇄"}
  .ids-node[data-drop="promote"]::after{content:"↑";background:var(--_promote)}
  :is(.ids-node,.ids-part)[data-drop="copy"]::after{content:"+"}

  .ids-form{display:inline-flex;align-items:center}
  /* The variation sequences of a component, opened from its corner. */
  .ids-forms-toggle{position:absolute;z-index:1;right:3px;bottom:3px;display:grid;place-items:center;width:18px;height:18px;padding:0;border-radius:5px;color:var(--_muted);background:var(--_surface)}
  .ids-head > .ids-forms-toggle{position:static;margin-inline-end:4px}
  .ids-forms-toggle svg{width:12px;height:12px}
  .ids-forms-toggle:not(:disabled):hover,.ids-forms-toggle[aria-expanded="true"],.ids-forms-toggle.varied{color:var(--_accent);border-color:var(--_accent)}
  /* An enclosing part keeps its button in the band its glyph stands in, clear of the part inside. */
  .enclosure > .ids-parts > .ids-cell[data-index="0"] > .ids-forms-toggle{right:1px;bottom:1px;width:14px;height:14px}
  .enclosure > .ids-parts > .ids-cell[data-index="0"] > .ids-forms-toggle svg{width:10px;height:10px}
  :is([data-op="⿸"],[data-op="⿵"]) > .ids-parts > .ids-cell[data-index="0"] > .ids-forms-toggle{bottom:auto;top:1px}
  [data-op="⿹"] > .ids-parts > .ids-cell[data-index="0"] > .ids-forms-toggle{right:auto;bottom:auto;left:1px;top:1px}
  :is([data-op="⿷"],[data-op="⿽"]) > .ids-parts > .ids-cell[data-index="0"] > .ids-forms-toggle{right:auto;left:1px}
  @container (max-height:40px) or (max-width:40px){
    .ids-forms-toggle,.ids-vs-badge{display:none}
  }

  /* Device-pixel minimum borders and controls cannot fit in the smallest cells.
     Clip the header visually while keeping its node button available to keyboard navigation. */
  @container (max-height:12px) or (max-width:12px){
    .ids-node{border-width:0;padding:0}
    .ids-head{inset:0;overflow:hidden;clip-path:inset(50%)}
    .ids-part,.ids-part.chosen,.ids-part[data-drop]{border-width:0;padding:0}
    :is(.ids-node,.ids-part)[data-drop]::after{display:none}
  }

  .ids-menu{position:fixed;z-index:50;display:flex;flex-direction:column;gap:2px;width:max-content;max-width:270px;max-height:calc(100dvh - 16px);overflow-y:auto;padding:6px;
    border:1px solid var(--_line);border-radius:10px;background:var(--_surface);box-shadow:0 10px 30px rgb(0 0 0 / .18)}
  .ids-menu-title{margin:2px 6px 4px;font-size:11px;color:var(--_muted)}
  .ids-menu-ucv{color:inherit;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 45%,transparent);text-underline-offset:2px}
  .ids-menu-ucv:hover,.ids-menu-ucv:focus-visible{color:var(--_accent);text-decoration-color:currentColor}
  .ids-menu-ops{display:grid;grid-template-columns:repeat(6,32px);gap:2px}
  .ids-menu-op{display:grid;place-items:center;height:30px;padding:0;border-color:transparent !important;background:none !important}
  .ids-menu-op:hover,.ids-menu-op:focus-visible{background:var(--_accent-light) !important}
  .ids-menu-forms{display:grid;grid-template-columns:repeat(6,40px);gap:2px}
  .ids-menu-form{display:grid;place-items:center;align-content:center;gap:1px;min-height:40px;padding:3px 2px;font-size:28px;border-color:transparent !important;background:none !important}
  .ids-menu-vs{font:600 8.5px/1.1 var(--ids-ui-font,system-ui,sans-serif);font-variant-numeric:tabular-nums;color:var(--_accent);white-space:nowrap}
  .ids-menu-form:hover,.ids-menu-form:focus-visible{background:var(--_surface-selected) !important}
  .ids-menu-form[aria-checked="true"]{border-color:var(--_accent) !important;background:var(--_accent-light) !important}
  .ids-menu-sep{height:1px;margin:4px 2px;background:var(--_line)}
  .ids-menu-item{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:6px 8px;font-size:13px;text-align:left;
    border-color:transparent !important;background:none !important}
  .ids-menu-item:not(:disabled):hover,.ids-menu-item:focus-visible{background:var(--_surface-selected) !important}
  .ids-menu-item kbd,.ids-menu-seq{font:12px ui-monospace,"SF Mono",Menlo,Consolas,monospace;color:var(--_muted)}
  .ids-menu-seq{font-family:var(--_font);font-size:14px}
  .ids-node:where(.tinted),.ids-part:where(.tinted){background:color-mix(in oklab,var(--tint) 10%,var(--_surface));color:color-mix(in oklab,var(--_ink) 80%,var(--tint))}
  .ids-tree:not(.dragging) :is(.ids-node.hovered,.ids-part.hovered){box-shadow:inset 0 0 0 2px var(--_accent)}
  .ids-node.hovered.tinted,.ids-part.hovered.tinted,.enclosure > .ids-parts > .ids-cell[data-index="1"] > .ids-part.hovered.tinted{background:color-mix(in oklab,var(--tint) 28%,var(--_surface))}
</style>
