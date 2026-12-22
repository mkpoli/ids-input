import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { babelStoneAdapter, paletteRows } from '../src/adapter/babelstone.js'

const formsText = readFileSync(new URL('../data/component-forms.tsv', import.meta.url), 'utf8')
const partsDoc = JSON.parse(readFileSync(new URL('../data/ids-parts.json', import.meta.url), 'utf8'))
const palette = paletteRows(partsDoc)

describe('babelStoneAdapter variants', () => {
  const adapter = babelStoneAdapter({ table: new Map(), formsText, palette, worker: null })

  it('surfaces verified radical variants for 木 (朩, 𣎳, 𣎴) and excludes compatibility radicals', async () => {
    const swaps = await adapter.variants?.('木')
    const chars = swaps?.map(item => item.char) ?? []
    expect(chars).toEqual(['朩', '𣎳', '𣎴'])
    expect(chars).not.toContain('木')
    expect(chars).not.toContain('⽊')
  })

  it('returns bidirectional variants sorted by palette usage (𣎳 -> 木, 朩, 𣎴)', async () => {
    const swaps = await adapter.variants?.('𣎳')
    expect(swaps?.map(item => item.char)).toEqual(['木', '朩', '𣎴'])
  })

  it('surfaces verified lookalike groups from ids-parts.json', async () => {
    expect((await adapter.variants?.('土'))?.map(item => item.char)).toContain('士')
    expect((await adapter.variants?.('日'))?.map(item => item.char)).toContain('曰')
    expect((await adapter.variants?.('未'))?.map(item => item.char)).toContain('末')
    expect((await adapter.variants?.('口'))?.map(item => item.char)).toContain('囗')
  })

  it('excludes compatibility forms and unused CJK Radicals Supplement duplicates', async () => {
    const water = (await adapter.variants?.('水'))?.map(item => item.char) ?? []
    expect(water).toEqual(['氵', '氺', '𣱱'])
    expect(water).not.toContain('⽔')
    expect(water).not.toContain('⺡')
  })

  it('keeps unrelated radicals 斗 and 鬥 separate', async () => {
    expect((await adapter.variants?.('斗'))?.map(item => item.char) ?? []).not.toContain('鬥')
    expect((await adapter.variants?.('鬥'))?.map(item => item.char) ?? []).not.toContain('斗')
  })

  it('works with formsText alone without a palette', async () => {
    const formsOnly = babelStoneAdapter({ table: new Map(), formsText, worker: null })
    const chars = (await formsOnly.variants?.('木'))?.map(item => item.char) ?? []
    expect(chars).toContain('朩')
    expect(chars).toContain('𣎳')
    expect(chars).toContain('𣎴')
    expect(chars).not.toContain('⽊')
  })
})
