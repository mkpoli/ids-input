import { describe, expect, it } from 'bun:test'
import { advance, decode, isControlToken, operatorArity, prefixFor } from '../demo/lib/han2ids-worker.js'

describe('han2ids v0.8 worker helpers', () => {
  it('recognizes bare and parameterized IDC operators', () => {
    expect(operatorArity('⿰')).toBe(2)
    expect(operatorArity('⿳')).toBe(3)
    expect(operatorArity('⿾')).toBe(1)
    expect(operatorArity('⿻[1:]')).toBe(2)
    expect(operatorArity('⿻[:-1]')).toBe(2)
    expect(operatorArity('木')).toBeNull()
    expect(operatorArity('#(丿𠃊)')).toBeNull()
  })

  it('identifies dialect control prefix tokens', () => {
    expect(isControlToken('<babel>')).toBe(true)
    expect(isControlToken('<zitools>')).toBe(true)
    expect(isControlToken('木')).toBe(false)
    expect(isControlToken('#(丿𠃊)')).toBe(false)
  })

  it('selects the matching prefix token for dual-dialect and legacy models', () => {
    const dual = { prefixTokens: { '<babel>': 4, '<zitools>': 5 } }
    expect(prefixFor(dual, 'raw')).toBe(4)
    expect(prefixFor(dual, 'zitools')).toBe(5)
    expect(prefixFor({ prefixTokens: {} }, 'raw')).toBeNull()
    expect(prefixFor({ prefixTokens: {} }, 'zitools')).toBeNull()
  })

  it('blocks control tokens from leaf emission and advances parameterized operators', () => {
    const itos = ['<pad>', '<bos>', '<eos>', '<unk>', '<babel>', '<zitools>', '⿻[1:]', '#(丿𠃊)', '日']
    const model = {
      itos,
      opIds: new Set([6]),
      controlIds: new Set([4, 5]),
    }
    const width = itos.length
    const logits = new Float32Array(3 * width).fill(-5)
    // Tempt decoder with huge logits on <babel>/<zitools> at every step.
    for (let pos = 0; pos < 3; pos += 1) {
      logits[pos * width + 4] = 99
      logits[pos * width + 5] = 99
    }
    logits[6] = 5 // ⿻[1:]
    logits[width + 7] = 5 // #(丿𠃊)
    logits[2 * width + 8] = 5 // 日

    const stack = [1]
    const s0 = decode(model, stack, logits, 0, 0)
    expect(itos[s0.choice]).toBe('⿻[1:]')
    advance(stack, itos[s0.choice])
    expect(stack).toEqual([0, 2])

    const s1 = decode(model, stack, logits, 1, 1)
    expect(itos[s1.choice]).toBe('#(丿𠃊)')
    advance(stack, itos[s1.choice])
    expect(stack).toEqual([0, 1])

    const s2 = decode(model, stack, logits, 2, 2)
    expect(itos[s2.choice]).toBe('日')
    advance(stack, itos[s2.choice])
    expect(stack).toEqual([])
  })
})
