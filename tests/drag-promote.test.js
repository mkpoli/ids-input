import { describe, expect, it } from 'bun:test'
import { plugin } from 'bun'
import { readFileSync } from 'node:fs'
import { compileModule } from 'svelte/compiler'
import { parse, reorderSiblings } from '../src/core/ids.js'
import { dropAction, onlyFilledDescendant, promotable, remapPromotePath, within } from '../src/svelte/part-drag.js'

plugin({
  name: 'svelte-js-promote',
  setup(build) {
    build.onLoad({ filter: /\.svelte\.js$/ }, args => ({
      contents: compileModule(readFileSync(args.path, 'utf8'), { filename: args.path, generate: 'client' }).js.code,
      loader: 'js',
    }))
  },
})

const { createEditor } = await import('../src/svelte/editor.svelte.js')
const tree = text => parse(text, { open: true }).tree

describe('drag-promoting a descendant onto an ancestor', () => {
  it('identifies strict descendant-to-ancestor drops and safe promotion', () => {
    expect(promotable([0], [])).toBe(true)
    expect(promotable([1, 0], [1])).toBe(true)
    expect(promotable([1, 0], [])).toBe(true)
    expect(promotable([0], [0])).toBe(false)
    expect(promotable([], [])).toBe(false)
    expect(promotable([0], [1])).toBe(false)
    expect(promotable([1], [1, 0])).toBe(false)
    expect(within([0], [0])).toBe(true)
    expect(within([0, 1], [0])).toBe(true)
    expect(within([], [0])).toBe(false)

    expect(onlyFilledDescendant(tree('⿱木⬚'), [0], [])).toBe(true)
    expect(onlyFilledDescendant(tree('⿱⿰木⬚⬚'), [0, 0], [])).toBe(true)
    expect(onlyFilledDescendant(tree('⿰木目'), [0], [])).toBe(false)
    expect(onlyFilledDescendant(tree('⿱木⬚'), [1], [])).toBe(false)
  })

  it('chooses the right dropAction for reorder, swap, empty sibling, and safe promote', () => {
    expect(dropAction(tree('⿱木⬚'), [0], [])).toBe('promote')
    expect(dropAction(tree('⿰木目'), [0], [])).toBeNull()
    expect(dropAction(tree('⿲木人⬚'), [0], [2])).toBe('swap')
    expect(dropAction(tree('⿲木人口'), [0], [2])).toBe('reorder')
    expect(dropAction(tree('⿰⿱木人口'), [0, 0], [1])).toBe('swap')
    expect(dropAction(tree('⿱木⬚'), [1], [])).toBeNull()
  })

  it('remaps paths through promotion', () => {
    expect(remapPromotePath([1, 0, 1], [1, 0], [1])).toEqual([1, 1])
    expect(remapPromotePath([1, 1], [1, 0], [1])).toBeNull()
    expect(remapPromotePath([0], [1, 0], [1])).toEqual([0])
  })

  it('does not create a no-op tree when reordering identical siblings', () => {
    const t = tree('⿱木木')
    expect(reorderSiblings(t, [0], [1])).toBe(t)
  })

  it('replaces ⿱A⬚ with A when A is promoted onto its parent, and undoes cleanly', () => {
    const editor = createEditor(() => ({ adapter: { structure: async () => [] } }))
    editor.reset('⿱木⬚')
    editor.promote([0], [])
    expect(editor.draft).toBe('木')
    expect(editor.chosen).toEqual([])
    editor.undo()
    expect(editor.draft).toBe('⿱木⬚')
    editor.redo()
    expect(editor.draft).toBe('木')
  })

  it('replaces a nested ancestor node without disturbing its siblings', () => {
    const editor = createEditor(() => ({ adapter: { structure: async () => [] } }))
    editor.reset('⿰亻⿱木⬚')
    editor.promote([1, 0], [1])
    expect(editor.draft).toBe('⿰亻木')
    expect(editor.chosen).toEqual([1])
  })

  it('ignores promoting an empty slot onto its ancestor', () => {
    const editor = createEditor(() => ({ adapter: { structure: async () => [] } }))
    editor.reset('⿱木⬚')
    editor.promote([1], [])
    expect(editor.draft).toBe('⿱木⬚')
  })

  it('does not overwrite an invalid field draft on reorder, swap, or promote', () => {
    const editor = createEditor(() => ({ adapter: { structure: async () => [] } }))
    editor.reset('⿱木⬚')
    // Simulate an unreadable draft in the field
    editor.edit(/** @type {HTMLInputElement} */ ({ value: '⿰木人口', selectionStart: 4, selectionEnd: 4, setSelectionRange() {} }))
    expect(editor.draft).toBe('⿰木人口')
    editor.promote([0], [])
    expect(editor.draft).toBe('⿰木人口')
    editor.reorder([0], [1])
    expect(editor.draft).toBe('⿰木人口')
    editor.swap([0], [1])
    expect(editor.draft).toBe('⿰木人口')
  })

  it('remaps keptPositional paths when swapping or promoting', () => {
    const editor = createEditor(() => ({ adapter: { structure: async () => [] } }))
    editor.reset('⿱𥫗木')
    editor.put('竹', [0])
    expect(editor.keptPositional.has('0\t竹')).toBe(true)
    editor.swap([0], [1])
    expect(editor.keptPositional.has('1\t竹')).toBe(true)
    expect(editor.keptPositional.has('0\t竹')).toBe(false)
  })
})
