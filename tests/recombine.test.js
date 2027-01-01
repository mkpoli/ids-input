import { describe, expect, test } from 'bun:test'
import {
  createSearch,
  crossPairs,
  elementsOf,
  operandsOf,
  recombinableChars,
  recombinations,
  wholeSplit,
} from '../src/core/index.js'

describe('component recombination helpers', () => {
  test('splits split-operator IDS into top-level operands and keeps overlaid shapes whole', () => {
    expect(operandsOf('⿰扌䍃')).toEqual(['扌', '䍃'])
    expect(operandsOf('⿲彳山攵')).toEqual(['彳', '山', '攵'])
    expect(operandsOf('⿰糹⿱爫木')).toEqual(['糹', '⿱爫木'])
    expect(operandsOf('⿻𠔾⿱丶丶')).toEqual([])
    expect(operandsOf('木')).toEqual([])
  })

  test('recognizes whole split descriptions of 2–3 single components', () => {
    expect(wholeSplit('⿰木䍃')).toEqual({ operator: '⿰', operands: ['木', '䍃'] })
    expect(wholeSplit('⿳亠口小')).toEqual({ operator: '⿳', operands: ['亠', '口', '小'] })
    expect(wholeSplit('⿰糹⿱爫木')).toBeNull()
    expect(wholeSplit('⿰立{12}')).toBeNull()
  })

  test('validates 2–3 Han character queries', () => {
    expect(recombinableChars('搖木')).toEqual(['搖', '木'])
    expect(recombinableChars('搖 木')).toEqual(['搖', '木'])
    expect(recombinableChars('木')).toBeNull()
    expect(recombinableChars('搖木水火')).toBeNull()
    expect(recombinableChars('ab')).toBeNull()
  })

  test('extracts elements and builds cross-character recombinations without duplicating written runs', () => {
    const chars = ['搖', '木']
    const { elements, written } = elementsOf(chars, [['⿰扌䍃'], []])
    expect(elements.map(e => e.text)).toEqual(['搖', '木', '扌', '䍃'])
    const pairs = recombinations(elements, written, chars, 2).map(p => p.join(''))
    expect(pairs).toContain('木䍃')
    expect(pairs).toContain('扌木')
    expect(pairs).toContain('䍃木')
    expect(pairs).not.toContain('扌䍃')
    expect(pairs).not.toContain('搖木')
    expect(pairs).not.toContain('搖扌')
    expect(crossPairs(elements).map(p => p.join(''))).toEqual(['搖木', '木扌', '木䍃'])
  })
})

describe('createSearch().recombine', () => {
  const miniTable = new Map([
    ['搖', ['⿰扌䍃']],
    ['木', ['木']],
    ['榣', ['⿰木䍃']],
    ['𢪮', ['⿰扌木']],
    ['𣟙', ['⿰木搖']],
    ['瑤', ['⿰王䍃']],
    ['搬', ['⿰扌般']],
    ['般', ['⿰舟殳']],
    ['舟', ['⿻𠔾⿱丶丶']],
    ['扎', ['⿰扌乚']],
    ['橚', ['⿰木肅']],
    ['𣘋', ['⿰木搬']],
  ])
  const idx = createSearch(miniTable)

  test('recombines 搖木 into 榣 (⿰木䍃), 𢪮 (⿰扌木), and 𣟙 (⿰木搖) plus two-level contained hits', () => {
    const res = idx.recombine('搖木')
    expect(res.problem).toBeUndefined()
    expect(res.elements).toEqual(['搖', '木', '扌', '䍃'])
    const recombinedChars = res.recombined.map(h => h.char)
    expect(recombinedChars).toContain('榣')
    expect(recombinedChars).toContain('𢪮')
    expect(recombinedChars).toContain('𣟙')
    expect(recombinedChars).not.toContain('搖')
    expect(recombinedChars).not.toContain('木')
    const yao = res.recombined.find(h => h.char === '榣')
    expect(yao?.sequence).toBe('⿰木䍃')
    expect(yao?.spans).toEqual([[1, 3]])
    // 𣘋 = ⿰木搬 (搬 = ⿰扌般) holds 木 + 扌 within two levels
    expect(res.contained.map(h => h.char)).toContain('𣘋')
  })

  test('finds 搬 (⿰扌般, 般 ⿰舟殳) in two-level contained hits for 舟扎 and ignores 1-stroke 乚 noise', () => {
    const res = idx.recombine('舟扎')
    expect(res.elements).toEqual(['舟', '扎', '扌', '乚'])
    expect(res.contained.map(h => h.char)).toContain('搬')
  })

  test('reports empty and invalid queries cleanly', () => {
    expect(idx.recombine('').problem).toBe('empty')
    expect(idx.recombine('木').problem).toBe('query')
    expect(idx.recombine('⿰木口').problem).toBe('query')
  })

  test('preserves component multiplicity across inputs, keeps subtraction whole, validates alternatives separately, and requires distinct folded occurrences', () => {
    const edgeTable = new Map([
      ['休', ['⿰亻木']],
      ['相', ['⿰木目']],
      ['林', ['⿰木木']],
      ['乌', ['㇯鸟丶']],
      ['木', ['木']],
      ['㭤', ['⿰木鸟']],
      ['沐', ['⿰氵木']],
      ['水', ['水']],
      ['洋', ['⿰氵羊']],
      ['沝', ['⿰水水']],
      ['𤆇', ['⿰木火', '⿰水口']],
      ['口', ['口']],
    ])
    const forms = new Map([['氵', '水']])
    const edgeIdx = createSearch(edgeTable, { forms })
    // 休相 -> 林 (both inputs supply 木)
    expect(edgeIdx.recombine('休相').recombined.map(h => h.char)).toContain('林')
    // 乌木 -> must NOT split ㇯鸟丶 into 鸟 + 丶 to produce 㭤
    expect(edgeIdx.recombine('乌木').recombined.map(h => h.char)).not.toContain('㭤')
    // 沐水 -> must NOT match 洋 (single 氵 cannot satisfy both 氵 and 水), DOES match 沝
    const muShui = edgeIdx.recombine('沐水')
    expect(muShui.contained.map(h => h.char)).not.toContain('洋')
    expect(muShui.recombined.map(h => h.char)).toContain('沝')
    // 木口 -> must NOT match 𤆇 by mixing alternative 1 (⿰木火) with alternative 2 (⿰水口)
    const muKou = edgeIdx.recombine('木口')
    expect(muKou.contained.map(h => h.char)).not.toContain('𤆇')

    // Multiplicity, incompatible source descriptions, and sub-description pairs
    const crTable = new Map([
      ['二', ['⿱一一']],
      ['旧', ['旧']],
      ['𠀥', ['⿳一旧一']],
      ['甲', ['⿰木火', '⿰水口']],
      ['乙', ['⿰金土']],
      ['丙', ['⿳木水金']],
      ['相', ['⿰木目']],
      ['湘', ['⿰氵相']],
      ['一', ['一']], ['木', ['木']], ['目', ['目']], ['氵', ['氵']],
      ['火', ['火']], ['水', ['水']], ['口', ['口']], ['金', ['金']], ['土', ['土']],
    ])
    const crIdx = createSearch(crTable)
    // Repeated 一 from 二 (⿱一一) combines with 旧 to match 𠀥 (⿳一旧一); public chips stay unique
    const erJiu = crIdx.recombine('二旧')
    expect(erJiu.recombined.map(h => h.char)).toContain('𠀥')
    expect(erJiu.elements).toEqual(['二', '旧', '一'])
    // Incompatible descriptions of 甲 (⿰木火 vs ⿰水口) must not combine into 丙 (⿳木水金)
    expect(crIdx.recombine('甲乙').recombined.map(h => h.char)).not.toContain('丙')
    // Distinct leaves inside one immediate sub-description (湘 → ⿰氵相, 相 → ⿰木目) match 木目
    expect(crIdx.recombine('木目').contained.map(h => h.char)).toContain('湘')
  })
})
