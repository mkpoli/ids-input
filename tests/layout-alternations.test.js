import { describe, expect, test } from 'bun:test'
import {
  DEFAULT_LAYOUT_RULES,
  layoutAlternations,
  parse,
  parseLayoutRules,
  recursiveAlternatives,
  write,
} from '../src/core/index.js'

const tree = text => {
  const result = parse(text, { open: true })
  if (result.problem) throw new Error(result.problem)
  return result.tree
}

const adapter = (structures = {}, encodings = {}) => ({
  structure: async char => (structures[char] ?? []).map(text => ({ text })),
  encoded: async (text, options) => {
    expect(options.exact).toBe(true)
    return encodings[text] ?? []
  },
})

const collect = async (part, source, options) => {
  const events = []
  for await (const event of recursiveAlternatives(part, source, options)) events.push(event)
  const alternatives = events.filter(event => event.type === 'alternative')
  return {
    events,
    texts: alternatives.map(event => write(event.tree)),
    operations: Object.fromEntries(alternatives.map(event => [write(event.tree), event.operation])),
  }
}

describe('layoutAlternations', () => {
  test('rotates anchored bottom-span, axis-swap, and flip patterns', () => {
    expect(layoutAlternations(tree('⿰亻⿱隹灬')).map(write)).toEqual(['⿱⿰亻隹灬'])
    expect(layoutAlternations(tree('⿱⿰亻隹灬')).map(write)).toContain('⿰亻⿱隹灬')
    expect(layoutAlternations(tree('⿰山夆')).map(write)).toEqual(['⿱山夆'])
    expect(layoutAlternations(tree('⿰禾火')).map(write)).toEqual(['⿰火禾'])
    expect(layoutAlternations(tree('⿰⿱里灬犬')).map(write)).toContain('⿱⿰里犬灬')
  })

  test('does not rotate unanchored component pairs', () => {
    expect(layoutAlternations(tree('⿱口木'))).toEqual([])
    expect(layoutAlternations(tree('⿰口寸'))).toEqual([])
    expect(layoutAlternations(tree('⿰亻⿱隹灬'), null)).toEqual([])
  })

  test('parses rule<TAB>anchor TSV tables including CRLF line endings', () => {
    const rules = parseLayoutRules('# comment\r\nrule\tanchor\tcount\r\nbottom_span_r\t灬\t7\r\nflip_lr\t禾\r\n')
    expect(rules.has('bottom_span_r:灬')).toBe(true)
    expect(rules.has('flip_lr:禾')).toBe(true)
    expect(rules.has('rule:anchor')).toBe(false)
    expect(DEFAULT_LAYOUT_RULES.has('bottom_span_r:灬')).toBe(true)
    expect(DEFAULT_LAYOUT_RULES.has('bottom_span_l:灬')).toBe(true)
  })
})

describe('recursiveAlternatives with layout alternations', () => {
  test('derives ⿱⿰亻隹灬 from 僬 and merges back to 僬 in reverse', async () => {
    const source = adapter(
      { 僬: ['⿰亻焦'], 焦: ['⿱隹灬'] },
      { '⿱隹灬': ['焦'], '⿰亻焦': ['僬'], '⿰亻隹': ['倠'] },
    )
    const forward = await collect('僬', source)
    expect(forward.texts).toContain('⿱⿰亻隹灬')
    expect(forward.operations['⿱⿰亻隹灬']).toBe('layout')
    expect(forward.texts).toContain('⿱倠灬')

    const reverse = await collect(tree('⿱⿰亻隹灬'), source)
    expect(reverse.texts).toContain('⿰亻⿱隹灬')
    expect(reverse.operations['⿰亻⿱隹灬']).toBe('layout')
    expect(reverse.texts).toContain('⿰亻焦')
    expect(reverse.texts).toContain('僬')
  })

  test('still yields local layout rewrites when lookups are disabled or fail', async () => {
    const failing = {
      structure: async () => { throw new Error('offline') },
      encoded: async () => { throw new Error('offline') },
    }
    const zeroLookups = await collect(tree('⿰山夆'), adapter(), { maxLookups: 0 })
    expect(zeroLookups.texts).toContain('⿱山夆')
    const failed = await collect(tree('⿰山夆'), failing)
    expect(failed.texts).toContain('⿱山夆')
  })

  test('reaches encoded positional variants like 峯 from 峰 and 黙 from 默', async () => {
    const source = adapter(
      { 峰: ['⿰山夆'], 默: ['⿰黑犬'], 黑: ['⿱里灬'] },
      { '⿱山夆': ['峯'], '⿱⿰里犬灬': ['黙'] },
    )
    const peak = await collect('峰', source)
    expect(peak.texts).toContain('⿱山夆')
    expect(peak.texts).toContain('峯')

    const silent = await collect('默', source)
    expect(silent.texts).toContain('⿱⿰里犬灬')
    expect(silent.texts).toContain('黙')
  })
})
