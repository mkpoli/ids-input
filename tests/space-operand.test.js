import { describe, expect, it } from 'bun:test'
import { isComponent, isDescription, isSpace, parse, write } from '../src/core/ids.js'
import { roughLayout } from '../src/core/preview.js'
import { tokens } from '../src/svelte/tokens.js'
import { fromSequence, validateDocument } from '../src/document/model.js'

describe('space operands (U+0020 and U+3000)', () => {
  it('accepts U+0020 and U+3000 as components and rejects other whitespace', () => {
    expect(isSpace(' ')).toBe(true)
    expect(isSpace('\u3000')).toBe(true)
    for (const ch of ['\t', '\n', '\r', '\u00A0', '\u2003', '⬚', '木', '']) {
      expect(isSpace(ch)).toBe(false)
    }
    expect(isComponent(' ')).toBe(false)
    expect(isComponent('\u3000')).toBe(false)
    expect(isComponent('\t')).toBe(false)
    expect(isComponent('\u00A0')).toBe(false)
  })

  it('parses and writes complete IDS descriptions containing spaces', () => {
    expect(isDescription('⿰ 木')).toBe(true)
    expect(isDescription('⿰\u3000木')).toBe(true)
    expect(isDescription('⿰  ')).toBe(true)
    expect(isDescription('⿰\t木')).toBe(false)
    expect(isDescription('⿰\u00A0木')).toBe(false)

    expect(parse('⿰ 木')).toEqual({ tree: { op: '⿰', parts: [' ', '木'] } })
    expect(parse('⿰\u3000木')).toEqual({ tree: { op: '⿰', parts: ['\u3000', '木'] } })
    expect(parse(' ', { open: true })).toEqual({ tree: ' ' })
    expect(parse('\u3000', { open: true })).toEqual({ tree: '\u3000' })
    expect(parse('⿰\t木')).toEqual({ problem: 'character' })
    expect(parse('⿰\u00A0木')).toEqual({ problem: 'character' })

    expect(write({ op: '⿰', parts: [' ', '木'] })).toBe('⿰ 木')
    expect(write({ op: '⿰', parts: ['\u3000', '木'] })).toBe('⿰\u3000木')
  })

  it('keeps space distinct from empty slots in roughLayout', () => {
    const leaves = roughLayout(parse('⿰ ⬚', { open: true }).tree)
    expect(leaves).toHaveLength(2)
    expect(leaves[0].char).toBe(' ')
    expect(leaves[1].char).toBeNull()
  })

  it('tokenizes and validates descriptions with leading or trailing space operands', () => {
    expect(tokens('⿰木 ')).toEqual([
      { path: [], start: 0, end: 3, tokenEnd: 1, text: '⿰' },
      { path: [0], start: 1, end: 2, tokenEnd: 2, text: '木' },
      { path: [1], start: 2, end: 3, tokenEnd: 3, text: ' ' },
    ])
    expect(tokens('⿰\u3000木')).toEqual([
      { path: [], start: 0, end: 3, tokenEnd: 1, text: '⿰' },
      { path: [0], start: 1, end: 2, tokenEnd: 2, text: '\u3000' },
      { path: [1], start: 2, end: 3, tokenEnd: 3, text: '木' },
    ])
    const doc = fromSequence('⿰木 ')
    expect(validateDocument(doc)).toEqual([])
  })
})
