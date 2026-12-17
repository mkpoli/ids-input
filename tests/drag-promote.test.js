import { describe, expect, it } from 'bun:test'
import { plugin } from 'bun'
import { readFileSync } from 'node:fs'
import { compileModule } from 'svelte/compiler'
import { promotable, within } from '../src/svelte/part-drag.js'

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

describe('drag-promoting a descendant onto an ancestor', () => {
  it('identifies strict descendant-to-ancestor drops', () => {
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
})
