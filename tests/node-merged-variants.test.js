import { describe, expect, it } from 'bun:test'
import { plugin } from 'bun'
import { readFileSync } from 'node:fs'
import { compileModule } from 'svelte/compiler'

plugin({
  name: 'svelte-js-node-variants',
  setup(build) {
    build.onLoad({ filter: /\.svelte\.js$/ }, args => ({
      contents: compileModule(readFileSync(args.path, 'utf8'), { filename: args.path, generate: 'client' }).js.code,
      loader: 'js',
    }))
  },
})

const { createEditor } = await import('../src/svelte/editor.svelte.js')

describe('merged character variants for a selected node', () => {
  it('loads swaps for characters that a selected node encodes (e.g. ⿱厶儿 -> 允)', async () => {
    const adapter = {
      structure: async () => [],
      encoded: async seq => (seq === '⿱厶儿' ? ['允'] : []),
      variants: async char => (char === '允' ? [{ char: '𠃔', count: 3 }] : []),
    }
    const editor = createEditor(() => ({ adapter }))
    editor.reset('⿰亻⿱厶儿')
    editor.choose([1])
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(editor.merges).toEqual(['允'])
    expect(editor.swaps).toEqual([{ char: '𠃔', count: 3 }])
  })
})
