import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { parse, write } from '../src/core/ids.js'
import { placeAt, positionalRespellings, positionalSuggestion, readPositionalForms } from '../src/core/positional.js'
import { chooseVariation, positionalFamiliesOfPart, variationFamiliesOfPart } from '../src/core/variation-families.js'

const forms = readPositionalForms(readFileSync(new URL('../data/positional-forms.tsv', import.meta.url), 'utf8'))
const suggested = (/** @type {string} */ text) => { const found = positionalSuggestion(parse(text).tree, forms); return found && write(found.tree) }

describe('a component spelled in full where characters write its positional form', () => {
  it('is respelled with the form, the description as typed left alone', () => {
    const tree = parse('⿱竹⿰魚羊').tree
    expect(suggested('⿱竹⿰魚羊')).toBe('⿱𥫗⿰魚羊')
    expect(write(tree)).toBe('⿱竹⿰魚羊')
    const [change] = positionalRespellings(tree, forms)
    expect(change).toMatchObject({ at: [0], place: 'top', from: '竹', to: '𥫗' })
    expect(change.formed).toBeGreaterThan(change.written * 20)
  })

  it('reads the place from the operator and the operand\'s position', () => {
    expect(suggested('⿰竹馬')).toBeNull()
    expect(suggested('⿱馬竹')).toBeNull()
    expect(suggested('⿳竹日心')).toBe('⿳𥫗日心')
    expect(suggested('⿰人⿱艸魚')).toBe('⿰亻⿱艹魚')
    expect(suggested('⿸广竹')).toBeNull()
  })

  it('offers nothing for a form already written, or a component written both ways', () => {
    expect(suggested('⿱𥫗⿰魚羊')).toBeNull()
    expect(suggested('⿰魚刀')).toBeNull()
    expect(suggested('⿱林火')).toBeNull()
    expect(suggested('竹')).toBeNull()
  })

  it('lists only components some character does write in full there', () => {
    for (const [, row] of forms) expect(row.written).toBeGreaterThanOrEqual(1)
    expect(forms.has('left\t言')).toBe(false)
  })

  it('resolves the positional place of any path in a tree', () => {
    expect(placeAt(parse('⿱竹⿰魚羊').tree, [0])).toBe('top')
    expect(placeAt(parse('⿱竹⿰魚羊').tree, [1])).toBe('bottom')
    expect(placeAt(parse('⿱竹⿰魚羊').tree, [1, 0])).toBe('left')
    expect(placeAt(parse('⿱竹⿰魚羊').tree, [1, 1])).toBe('right')
    expect(placeAt(parse('⿳竹日心').tree, [0])).toBe('top')
    expect(placeAt(parse('⿳竹日心').tree, [1])).toBeNull()
    expect(placeAt(parse('⿳竹日心').tree, [2])).toBe('bottom')
    expect(placeAt(parse('⿸广竹').tree, [0])).toBeNull()
    expect(placeAt(parse('竹').tree, [])).toBeNull()
  })

  it('skips paths explicitly ignored while keeping other positional suggestions', () => {
    const tree = parse('⿰人⿱竹木').tree
    expect(positionalSuggestion(tree, forms, { ignore: new Set(['0']) })?.changes.map(c => c.from)).toEqual(['竹'])
    expect(positionalSuggestion(tree, forms, { ignore: new Set(['0\t人']) })?.changes.map(c => c.from)).toEqual(['竹'])
    expect(positionalSuggestion(tree, forms, { ignore: new Set(['0\t手']) })?.changes.map(c => c.from)).toEqual(['人', '竹'])
    expect(positionalSuggestion(tree, forms, { ignore: new Set(['0', '1.0']) })).toBeNull()
  })
})

describe('positional variation families', () => {
  it('offers plain-character choices for both the full component and positional form in that place', () => {
    const topBamboo = positionalFamiliesOfPart('竹', 'top')
    expect(topBamboo).toHaveLength(1)
    expect(topBamboo[0].id).toBe('position/top/竹')
    expect(topBamboo[0].forms.map(f => f.text)).toEqual(['𥫗', '竹'])
    expect(positionalFamiliesOfPart('𥫗', 'top')).toEqual(topBamboo)
    expect(positionalFamiliesOfPart('竹', 'bottom')).toEqual([])
    expect(positionalFamiliesOfPart('竹', 'left')).toEqual([])
    expect(positionalFamiliesOfPart('竹', null)).toEqual([])
  })

  it('covers every pair in positional-forms.tsv without emitting full-form entities or compatibility ideographs', () => {
    for (const [key, row] of forms) {
      const [place, component] = key.split('\t')
      const families = positionalFamiliesOfPart(component, /** @type {import('../src/core/positional.js').Place} */ (place))
      expect(families.length).toBeGreaterThan(0)
      const texts = families[0].forms.map(f => f.text)
      expect(texts).toContain(row.form)
      expect(texts).toContain(component)
      expect(texts.every(t => !t.startsWith('&HC-') && !/[\uF900-\uFAFF\u{2F800}-\u{2FA1F}]/u.test(t))).toBe(true)
    }
    const grass = positionalFamiliesOfPart('艸', 'top')
    expect(grass[0].forms.map(f => f.text)).toEqual(['艹', '䒑', '艸'])
  })

  it('integrates with variationFamiliesOfPart and chooseVariation while preserving marks', () => {
    const families = variationFamiliesOfPart('𥫗\u0301', undefined, { place: 'top' })
    expect(families.some(f => f.id === 'position/top/竹')).toBe(true)
    const family = families.find(f => f.id === 'position/top/竹')
    const switched = family && chooseVariation('𥫗\u0301', family, '竹')
    expect(switched && write(switched)).toBe('竹\u0301')
    expect(variationFamiliesOfPart('竹', undefined, { place: 'bottom' })).toEqual([])
  })
})
