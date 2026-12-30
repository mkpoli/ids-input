<script>
  import { untrack } from 'svelte'
  import { tint } from './tokens.js'
  import { watchFallback } from './fallback-font.js'
  import IdsInlineEdit from './IdsInlineEdit.svelte'
  import { PART_DRAG, dropAction, neighbor, remapPromotePath, remapSiblingPath, remapSwapPath } from './part-drag.js'
  // The description as an indented list of its operators and parts, for choosing by row rather than by
  // box. A click on a row chooses that part, a click on its arrow opens or closes its parts, and a
  // part dragged from a palette or a search drops onto the row; a row of the list dropped beside a
  // sibling moves there or on any other row switches places with it. Arrow keys move, ArrowRight
  // opens a row or steps into it, ArrowLeft closes it or steps out, and Enter edits the row in place
  // as a double click does.
  import { isJurchen, isNode, isSpace, parse, samePath, write } from '../core/ids.js'
  import { variationSelector } from '../core/variation.js'
  import IdsPartIcon from './IdsPartIcon.svelte'
  import IdsWritten from './IdsWritten.svelte'
  import OperatorIcon from './OperatorIcon.svelte'

  /** @typedef {import('../core/ids.js').Part} Part */
  /** @typedef {import('../core/ids.js').Path} Path */
  /** @typedef {{ key: string, path: Path, level: number, node: boolean, op?: string, part?: string | null, seq: string, name: string }} Row */
  /** @type {{ editor: import('./editor.svelte.js').Editor }} */
  let { editor } = $props()
  const t = $derived(editor.t)
  /** @param {Path} path */
  const key = path => path.join('.')
  /** @type {Set<string>} */
  let collapsed = $state(new Set())
  /** @type {WeakMap<object, Set<string>>} */ const collapsedByTree = new WeakMap()
  let rememberedTree = untrack(() => editor.tree)
  $effect(() => {
    const current = editor.tree
    if (current === rememberedTree) return
    if (isNode(rememberedTree)) collapsedByTree.set(rememberedTree, new Set(untrack(() => collapsed)))
    const saved = isNode(current) ? collapsedByTree.get(current) : undefined
    const reorder = untrack(() => editor.change?.reorder), swap = untrack(() => editor.change?.swap)
    if (saved) collapsed = new Set(saved)
    else if (reorder) collapsed = new Set([...untrack(() => collapsed)].map(value => key(remapSiblingPath(value ? value.split('.').map(Number) : [], reorder.from, reorder.to))))
    else if (swap) collapsed = new Set([...untrack(() => collapsed)].map(value => key(remapSwapPath(value ? value.split('.').map(Number) : [], swap.from, swap.to))))
    rememberedTree = current
  })
  /** @type {string | null} */
  let focusKey = $state(null)
  /** @typedef {'reorder' | 'swap' | 'promote' | 'copy'} DropKind */
  /** @type {string | null} */
  let overKey = $state(null)
  let overAction = $state(/** @type {DropKind | null} */ (null))
  /** @param {Row} row */
  const overKind = row => overKey === row.key ? overAction : null
  /** @type {{ path: Path, tree: Part } | null} */ let dragging = $state.raw(null)
  /** @param {DragEvent} event @param {Path} path */
  function startDrag(event, path) {
    if (editor.disabled || !path.length || !event.dataTransfer) return
    dragging = { path, tree: editor.tree }
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(PART_DRAG, '1')
    event.stopPropagation()
  }
  function endDrag() { dragging = null; overKey = null; overAction = null }

  /** @type {HTMLElement | null} */
  let listEl = $state(null)
  $effect(() => { if (listEl) return watchFallback(listEl) })
  /** @type {{ path: Path } | null} */ let editing = $state(null)
  /** @type {{ key: string, x: number, y: number, time: number } | null} */ let firstClick = null
  /** @param {Row} row */
  function editRow(row) { if (!editor.disabled) { editor.choose(row.path, { toggle: false }); editing = { path: row.path } } }

  /** @type {Row[]} */
  const rows = $derived.by(() => {
    /** @type {Row[]} */
    const out = []
    /** @param {Part} part @param {Path} path @param {number} level @param {{ op: string, n: number } | null} parent */
    const walk = (part, path, level, parent) => {
      if (isNode(part)) {
        out.push({ key: key(path), path, level, node: true, op: part.op, seq: write(part), name: editor.name(part.op) })
        if (collapsed.has(key(path))) return
        part.parts.forEach((inner, i) => walk(inner, [...path, i], level + 1, { op: part.op, n: i + 1 }))
        return
      }
      const shown = part === null ? t('ids.empty') : part === ' ' ? 'U+0020' : part === '\u3000' ? 'U+3000' : part
      const name = parent ? t('ids.part', { part: shown, n: parent.n, name: editor.name(parent.op) }) : shown
      out.push({ key: key(path), path, level, node: false, part, seq: part ?? '⬚', name })
    }
    if (editor.tree) walk(editor.tree, [], 0, null)
    return out
  })
  $effect(() => {
    const current = editing
    if (current && !rows.some(row => row.key === key(current.path))) editing = null
  })
  const tabStop = $derived(rows.some(row => row.key === focusKey) ? focusKey : rows[0]?.key)
  /** @param {Row} row */
  const selected = row => editor.chosen !== null && key(editor.chosen) === row.key
  /** @param {Row} row */
  const rowLabel = row => row.node
    ? t('ids.node', { name: row.name, sequence: row.seq })
    : t('ids.choose', { part: row.name })

  /** @param {string} key */
  function focusRow(key) {
    focusKey = key
    queueMicrotask(() => /** @type {HTMLElement | null | undefined} */ (listEl?.querySelector(`[data-path="${CSS.escape(key)}"]`))?.focus())
  }
  /** Expand the ancestors of the slot selected after editing. @param {Path} path */
  function reveal(path) {
    const next = new Set(collapsed)
    for (let i = 0; i < path.length; i++) next.delete(key(path.slice(0, i)))
    collapsed = next
  }
  /** @param {Path} from @param {Path} to */
  function move(from, to) {
    const before = editor.tree
    if (isNode(before)) collapsedByTree.set(before, new Set(collapsed))
    editor.reorder(from, to)
    if (editor.tree !== before) {
      collapsed = new Set([...collapsed].map(value => key(remapSiblingPath(value ? value.split('.').map(Number) : [], from, to))))
      focusKey = key(to)
      rememberedTree = editor.tree
      if (isNode(rememberedTree)) collapsedByTree.set(rememberedTree, new Set(collapsed))
    }
  }
  /** @param {Path} from @param {Path} to */
  function exchange(from, to) {
    const before = editor.tree
    if (isNode(before)) collapsedByTree.set(before, new Set(collapsed))
    editor.swap(from, to)
    if (editor.tree !== before) {
      collapsed = new Set([...collapsed].map(value => key(remapSwapPath(value ? value.split('.').map(Number) : [], from, to))))
      focusKey = key(to)
      rememberedTree = editor.tree
      if (isNode(rememberedTree)) collapsedByTree.set(rememberedTree, new Set(collapsed))
    }
  }
  /** @param {Path} from @param {Path} to */
  function promote(from, to) {
    const before = editor.tree
    if (isNode(before)) collapsedByTree.set(before, new Set(collapsed))
    editor.promote(from, to)
    if (editor.tree !== before) {
      /** @type {Set<string>} */
      const next = new Set()
      for (const value of collapsed) {
        const mapped = remapPromotePath(value ? value.split('.').map(Number) : [], from, to)
        if (mapped) next.add(key(mapped))
      }
      collapsed = next
      focusKey = key(to)
      rememberedTree = editor.tree
      if (isNode(rememberedTree)) collapsedByTree.set(rememberedTree, new Set(collapsed))
    }
  }
  /** @param {Path} from @param {Path} to @param {'reorder' | 'swap' | 'promote'} action */
  function performDrop(from, to, action) {
    if (action === 'reorder') move(from, to)
    else if (action === 'swap') exchange(from, to)
    else promote(from, to)
  }
  // Lifting a box with the space bar: Space lifts the focused row, Space on another row places it,
  // Escape lets it go. The arrows move the focus between rows in the meantime.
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
    focusRow(key(to))
  }
  /** @param {Row} row */
  function toggle(row) {
    const next = new Set(collapsed)
    if (next.has(row.key)) next.delete(row.key); else next.add(row.key)
    collapsed = next
  }
  /** @param {MouseEvent} event @param {Row} row */
  function clickRow(event, row) {
    if (editor.disabled) return
    focusRow(row.key)
    const target = /** @type {HTMLElement} */ (event.target)
    if (row.node && target.closest('[data-toggle]')) { toggle(row); return }
    editor.choose(row.path)
  }
  /** @param {KeyboardEvent} event @param {number} index */
  function keyRow(event, index) {
    if (event.target !== event.currentTarget) return
    const row = rows[index]
    if (!row) return
    if (event.key === ' ') {
      event.preventDefault()
      if (event.repeat || editor.disabled) return
      if (carry && samePath(carry.path, row.path)) { carry = null; return }
      if (carry) { placeCarry(row.path); return }
      if (!row.path.length) return
      carry = { path: row.path, tree: editor.tree }
      editor.choose(row.path, { toggle: false })
      return
    }
    if (event.key === 'Escape' && carry) { event.preventDefault(); carry = null; return }
    if (event.key === 'Escape' && !event.isComposing && !editor.disabled && editor.chosen !== null) { event.preventDefault(); editor.choose(null); return }
    if (event.key === 'F2') { event.preventDefault(); editRow(row); return }
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing && ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) {
      const next = neighbor(editor.tree, row.path, ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1)
      if (row.path.length && !editor.disabled) { event.preventDefault(); if (next) { move(row.path, next); focusRow(key(next)) } }
      return
    }
    if (event.key === 'Enter' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!editor.disabled) editRow(row); return }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = rows[index + (event.key === 'ArrowDown' ? 1 : -1)]
      if (next) focusRow(next.key)
      return
    }
    if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); const next = event.key === 'Home' ? rows[0] : rows[rows.length - 1]; if (next) focusRow(next.key); return }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      if (row.node && collapsed.has(row.key)) { toggle(row); return }
      const next = rows[index + 1]
      if (next && next.level > row.level) focusRow(next.key)
      return
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      if (row.node && !collapsed.has(row.key)) { toggle(row); return }
      for (let i = index - 1; i >= 0; i--) if (rows[i].level < row.level) { focusRow(rows[i].key); return }
    }
  }
  /** @param {DragEvent} event @param {Row} row */
  function dragOver(event, row) {
    if (editor.disabled || !event.dataTransfer) return
    if (event.dataTransfer.types.includes(PART_DRAG)) {
      if (!dragging || dragging.tree !== editor.tree) return
      const action = dropAction(editor.tree, dragging.path, row.path)
      if (!action) return
      event.preventDefault(); event.dataTransfer.dropEffect = 'move'; overKey = row.key; overAction = action; return
    }
    if (!event.dataTransfer.types.includes('text/plain')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    overKey = row.key; overAction = 'copy'
  }
  /** @param {DragEvent} event @param {Row} row */
  function drop(event, row) {
    overKey = null; overAction = null
    if (event.dataTransfer?.types.includes(PART_DRAG)) {
      if (!dragging || dragging.tree !== editor.tree) return
      const from = dragging.path, action = dropAction(editor.tree, from, row.path)
      dragging = null
      if (!action) return
      event.preventDefault()
      performDrop(from, row.path, action)
      return
    }
    const raw = event.dataTransfer?.getData('text/plain') ?? ''
    const given = isSpace(raw) || (raw && !parse(raw, { open: true }).problem) ? raw : raw.trim()
    if (!given || editor.disabled) return
    event.preventDefault()
    editor.take(given, row.path)
  }
</script>

<svelte:window onclickcapture={event => {
  const target = /** @type {Element} */ (event.target)
  if (event.detail === 1) {
    const row = target.closest('.ids-treelist [data-path]')
    firstClick = row && listEl?.contains(row) && !target.closest('[data-toggle],.inline-edit')
      ? { key: row.getAttribute('data-path') ?? '', x: event.clientX, y: event.clientY, time: event.timeStamp } : null
  } else if (event.detail === 2 && firstClick && event.timeStamp - firstClick.time < 1000
    && Math.abs(event.clientX - firstClick.x) < 5 && Math.abs(event.clientY - firstClick.y) < 5) {
    const row = rows.find(row => row.key === firstClick?.key)
    firstClick = null
    if (row && !editor.disabled) { event.preventDefault(); event.stopPropagation(); editRow(row) }
  }
}} />
<div class="ids-treelist" role="presentation" bind:this={listEl} onpointerdown={event => {
  const target = /** @type {HTMLElement} */ (event.target)
  if (!editor.disabled && (target === event.currentTarget || target.matches('ul[role="tree"]'))) {
    const active = document.activeElement
    if (editing && active instanceof HTMLElement && listEl?.contains(active)) active.blur()
    editor.choose(null)
  }
}}>
  <ul role="tree" aria-label={t('ids.structure')}>
    {#each rows as row, index (row.key)}
      {@const vs = row.node ? null : variationSelector(row.part)}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <li role="treeitem" data-character={row.node ? undefined : row.part ?? undefined} data-vs={vs?.tag} draggable={!editor.disabled && row.path.length > 0 && (!editing || key(editing.path) !== row.key)} ondragstart={event => startDrag(event, row.path)} ondragend={endDrag} class:dragged={dragging !== null && key(dragging.path) === row.key} class:node={row.node} class:vs={Boolean(vs)} class:carried={carry !== null && carry.path.join('.') === row.key} class:chosen={selected(row)} class:hovered={editor.isHovered(row.path)} class:tinted={editor.isTinted(row.path)} data-drop={overKind(row) ?? undefined} data-path={row.key}
        aria-level={row.level + 1} aria-selected={selected(row)} aria-expanded={row.node ? !collapsed.has(row.key) : undefined} aria-keyshortcuts="Space"
        aria-label={`${rowLabel(row)}${vs ? ` (${vs.tag})` : ''}`} title={`${rowLabel(row)}${vs ? ` · ${vs.tag} (${vs.codePoint})` : ''}${row.path.length ? ` · ${t('ids.dragSibling')}` : ''}`} tabindex={row.key === tabStop ? 0 : -1}
        style:--level={row.level} style:--tint={tint(row.path, row.node)}
        onpointerenter={() => editor.hover(row.path)} onpointerleave={() => editor.hover(null)} onfocus={() => focusKey = row.key} onclick={event => clickRow(event, row)} onkeydown={event => keyRow(event, index)}
        ondragover={event => dragOver(event, row)} ondragleave={() => { overKey = null; overAction = null }} ondrop={event => drop(event, row)}>
        <span class="toggle" data-toggle aria-hidden="true">{row.node ? collapsed.has(row.key) ? '▸' : '▾' : ''}</span>
        {#if editing && key(editing.path) === row.key}
          {#key editing}<IdsInlineEdit {editor} path={row.path} owner={listEl} onreveal={reveal} onclose={() => editing = null} />{/key}
        {:else if row.node}
          {@const op = row.op ?? ''}
          <OperatorIcon {op} size={16} />
          <span class="name">{row.name}</span>
        {:else}
          <span class="part" class:empty={row.part === null} lang="ja">{#if row.part !== null && isSpace(row.part)}<span class="ids-space" aria-hidden="true">␣</span>{:else if vs && editor.adapter.icon && !isJurchen(vs.base)}<span class="part-form"><IdsPartIcon sequence={vs.sequence} adapter={editor.adapter} />{(row.part ?? '').slice(vs.sequence.length)}</span>{:else}<span><IdsWritten text={row.part ?? '⬚'} adapter={editor.adapter} /></span>{/if}</span>
          {#if vs}<span class="vs-tag">{vs.tag}</span>{/if}
          <span class="name">{row.part === null ? t('ids.empty') : vs ? vs.codePoint : ''}</span>
        {/if}
      </li>
    {/each}
  </ul>
</div>

<style>
  .ids-treelist{
    --_ink:var(--ids-ink,light-dark(#1c1c22,#ececf2));--_muted:var(--ids-muted,light-dark(#686874,#9d9daa));
    --_line:var(--ids-line,light-dark(#e1e1e8,#2e2e36));--_surface:var(--ids-surface,light-dark(#fff,#1b1b20));
    --_surface-subtle:var(--ids-surface-subtle,light-dark(#f6f6f9,#16161a));--_accent:var(--ids-accent,light-dark(#2944c7,#8ea8ff));
    --_accent-light:var(--ids-accent-light,light-dark(#e9edfd,#232c4c));--_focus:var(--ids-focus,light-dark(#2944c7,#8ea8ff));
    --_font:var(--ids-font,"IDS Numbered","IDS Strokes","IDS Seal","IDS Parts","IDS Tangut","IDS New Korean","IDS Shuishu","IDS Jurchen","IDS Operators","Noto Sans CJK JP","Noto Sans JP","Hiragino Sans","Yu Gothic","Microsoft YaHei","PingFang SC",var(--ids-glyph-fallback, var(--fallback-font, "IDS Fallback")),sans-serif);
    height:100%;min-height:0;overflow:auto;padding:4px;color:var(--_ink)}
  ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:1px}
  li{display:flex;align-items:center;gap:8px;min-height:var(--ids-control-h-sm,32px);padding:3px 8px 3px calc(4px + var(--level) * 16px);border:1px solid transparent;border-radius:var(--ids-radius-sm,8px);cursor:pointer}
  li[draggable="true"]{cursor:grab}
  li[draggable="true"]:active{cursor:grabbing}
  li:hover{border-color:var(--_line);background:var(--_surface-subtle)}
  li.chosen{border-color:var(--_accent);background:var(--_accent-light)}
  li{transition:transform .14s ease,opacity .14s ease,border-color .14s ease,background-color .14s ease,box-shadow .14s ease}
  li[data-drop="reorder"]{border-color:var(--_accent);box-shadow:0 0 0 2px color-mix(in oklab,var(--_accent) 22%,transparent)}
  li[data-drop="swap"]{border-color:var(--_accent);background:var(--_accent-light);box-shadow:0 0 0 2px color-mix(in oklab,var(--_accent) 26%,transparent)}
  li[data-drop="copy"]{border-style:dashed;border-color:var(--_accent);background:color-mix(in oklab,var(--_accent-light) 65%,var(--_surface))}
  li[data-drop="promote"]{--_promote:light-dark(#0f766e,#5eead4);--_promote-light:light-dark(#e6f7f5,#153634);border-color:var(--_promote);background:var(--_promote-light);box-shadow:0 0 0 2px color-mix(in oklab,var(--_promote) 28%,transparent)}
  li[data-drop]::after{display:grid;place-items:center;flex:none;min-width:18px;height:18px;padding:0 4px;border-radius:999px;background:var(--_accent);color:var(--_surface);font:600 11px/1 var(--ids-ui-font,system-ui,sans-serif)}
  li[data-drop="reorder"]::after{content:"↕"}
  li[data-drop="swap"]::after{content:"⇄"}
  li[data-drop="promote"]::after{content:"↑";background:var(--_promote)}
  li[data-drop="copy"]::after{content:"+"}
  li.carried{outline:2px dashed var(--_accent);outline-offset:-2px;box-shadow:0 3px 10px color-mix(in oklab,var(--_accent) 20%,transparent)}
  li.dragged{opacity:.35;border-style:dashed;transform:scale(.98)}
  li:has(:global(.inline-edit)){position:relative;z-index:70}
  li:focus-visible{outline:2px solid var(--_focus);outline-offset:-2px}
  .toggle{display:grid;place-items:center;width:14px;flex:none;color:var(--_muted);font-size:11px}
  .part{display:grid;place-items:center;min-width:22px;font-family:var(--_font);font-size:20px;line-height:1.1}
  .part-form{display:inline-flex;align-items:center}
  .part.empty{font-size:15px;color:var(--_muted)}
  .ids-space{color:var(--_muted);font-family:system-ui,sans-serif}
  .vs-tag{flex:none;padding:1px 5px;border-radius:4px;background:var(--_accent-light);color:var(--_accent);border:1px solid color-mix(in oklab,var(--_accent) 35%,transparent);font:600 10px/1.2 var(--ids-ui-font,system-ui,sans-serif);font-variant-numeric:tabular-nums;white-space:nowrap}
  .name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--_muted)}
  li:where(.tinted){background:color-mix(in oklab,var(--tint) 9%,var(--_surface));color:color-mix(in oklab,var(--_ink) 80%,var(--tint))}
  li.hovered{position:relative;border-left:2px solid var(--_accent);border-right:2px solid var(--_accent);border-radius:0;padding-left:calc(3px + var(--level) * 16px);padding-right:7px}
  li.hovered.tinted{background:color-mix(in oklab,var(--tint) 28%,var(--_surface))}
  li.hovered + li.hovered::before{content:"";position:absolute;top:-3px;left:-2px;right:-2px;height:3px;box-sizing:border-box;border-left:2px solid var(--_accent);border-right:2px solid var(--_accent);background:inherit;pointer-events:none}
  li.hovered:not(li.hovered + li.hovered){border-radius:8px 8px 0 0;box-shadow:inset 0 2px var(--_accent)}
  li.hovered:not(:has(+ li.hovered)){border-radius:0 0 8px 8px;box-shadow:inset 0 -2px var(--_accent)}
  li.hovered:not(li.hovered + li.hovered):not(:has(+ li.hovered)){border-radius:8px;box-shadow:inset 0 2px var(--_accent),inset 0 -2px var(--_accent)}
</style>
