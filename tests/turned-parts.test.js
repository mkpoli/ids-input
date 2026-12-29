import { describe, expect, it } from 'bun:test'
import { parse, swapOp, turnAngle, write, unfinishedModifier, awaitsModifier } from '../src/core/ids.js'
import { tokens } from '../src/core/decompose.js'
import { idsLevels } from '../src/core/ids-levels.js'
import { substituteSequences } from '../src/core/search-shapes.js'
import { createSearch } from '../src/core/search.js'
import { componentIndex } from '../src/adapter/containing.js'
import { replacementExpression, resolveReplacementExpression, unaliasReplacementInput } from '../src/core/replacement-expression.js'
import { exportIds } from '../src/core/ids-dialects.js'
import { unalias } from '../src/core/aliases.js'
import { roughLayout } from '../src/core/preview.js'

const index = { version: 1, partOf: () => null, partIdOf: () => null }

describe('an angle after ⿿', () => {
  it('leaves an angle as text until its bracket closes', () => {
    for (const text of ['⿿[', '⿳艹⿿[4', '⿿[-90', '⿻[1:']) expect(unfinishedModifier(text)).toBe(true)
    for (const text of ['[', '木[4', '⿰[4', '⿿[45]', '⿿[45]工', '⿿[木', '']) expect(unfinishedModifier(text)).toBe(false)
    for (const text of ['⿿[', '⿿[45木', '⿳艹⿿[4工木']) expect(awaitsModifier(text)).toBe(true)
    for (const text of ['⿿[45]木', '⿿[45]木木', '⿿[木木', '⿰[4']) expect(awaitsModifier(text)).toBe(false)
  })
  it('is read and written back', () => {
    for (const text of ['⿿[90]足', '⿿[-90]足', '⿰木⿿[270]足', '⿱艹⿿[±45]屮', '⿿[45d]足', '⿿足']) {
      const read = parse(text)
      expect(read.problem).toBeUndefined()
      expect(write(read.tree)).toBe(text)
    }
    expect(['', '90', '-90', '±180', '45d', '360'].map(turnAngle)).toEqual([180, 90, 270, 180, 45, 0])
    expect(unalias('RO[90]足')).toBe('⿿[90]足')
  })

  it('is refused where it is no angle', () => {
    for (const text of ['⿿[400]足', '⿿[1:]足', '⿿[x]足']) expect(parse(text).problem).toBeDefined()
  })

  it('stays as written in a form without angles, and is reported', () => {
    for (const form of ['unicode', 'ivs', 'babelstone']) {
      const out = exportIds('⿰木⿿[90]足', form, index)
      expect(out.text).toBe('⿰木⿿[90]足')
      expect(out.lossy).toEqual([{ path: [1], partId: '', written: '⿿[90]', emitted: '⿿[90]', reason: 'turn-angle' }])
      expect(exportIds('⿿足', form, index).lossy).toEqual([])
      expect(exportIds('⿿[180]足', form, index).lossy).toEqual([])
    }
  })

  it('lays the first part of a row at the top once turned by 90, at the foot by 270', () => {
    const boxes = text => roughLayout(parse(text).tree).map(leaf => [leaf.char, ...leaf.box, leaf.turn])
    expect(boxes('⿿[90]⿰木口')).toEqual([['木', 0, 0, 1, 0.5, 90], ['口', 0, 0.5, 1, 1, 90]])
    expect(boxes('⿿[-90]⿰木口')).toEqual([['木', 0, 0.5, 1, 1, 270], ['口', 0, 0, 1, 0.5, 270]])
    expect(boxes('⿾⿿[90]足')).toEqual([['足', 0, 0, 1, 1, 270]])
  })
  it('is never looked up as the half turn', () => {
    const table = new Map([['甲', ['⿿足']], ['乙', ['⿿[90]足']], ['丙', ['⿰木⿿[270]足']]])
    const search = createSearch(table)
    const found = text => search.search(text).hits.map(hit => hit.char)
    expect(found('⿿足')).toEqual(['甲'])
    expect(found('⿿[90]足')).toEqual(['乙'])
    expect(found('⿰木⿿[-90]足')).toEqual(['丙'])
    const shaped = text => search.structure(text).hits.map(hit => [hit.char, hit.sequence])
    expect(shaped('⿿足')).toEqual([['甲', '⿿足']])
    expect(shaped('⿿[90]足')).toEqual([['乙', '⿿[90]足']])
    expect(tokens('⿿[90]足')).toEqual(['⿿[90]', '足'])
  })

  it('stays through simplified levels, substitutions and the same operator chosen again', () => {
    expect(idsLevels('⿿[90]足')).toEqual({ detailed: '⿿[90]足', plain: '⿿[90]足', structure: '⿿[90]足' })
    expect(substituteSequences('⿿[90]足')).toEqual([])
    expect(write(swapOp(parse('⿿[90]足').tree, [], '⿿').tree)).toBe('⿿[90]足')
    expect(write(swapOp(parse('⿿[90]足').tree, [], '⿾').tree)).toBe('⿾足')
  })

  it('stays round a replacement', async () => {
    const structure = async char => char === '休' ? [{ text: '⿰亻木' }] : []
    const tree = await resolveReplacementExpression(replacementExpression('⿿[90]🔄休亻氵'), structure)
    expect(write(tree)).toBe('⿿[90]⿰氵木')
  })

  it('moves the parts of a row round between the axes', () => {
    const [left, right] = roughLayout(parse('⿿[45]⿰木口').tree)
    const middle = ({ box }) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]
    expect(middle(left)[0]).toBeLessThan(0.5)
    expect(middle(left)[1]).toBeLessThan(0.5)
    expect(middle(left)[0]).toBeCloseTo(middle(left)[1], 9)
    expect(middle(right)[0]).toBeGreaterThan(0.5)
    expect([left.turn, left.lean]).toEqual([undefined, 45])
    // Each leaf keeps its shape and leans as a whole: every corner stays in the square.
    for (const { box, lean } of [left, right]) {
      const [x, y] = middle({ box }), w = (box[2] - box[0]) / 2, h = (box[3] - box[1]) / 2, a = lean * Math.PI / 180
      expect(h / w).toBeCloseTo(2, 9)
      for (const [dx, dy] of [[w, h], [w, -h], [-w, h], [-w, -h]]) for (const v of [x + dx * Math.cos(a) - dy * Math.sin(a), y + dx * Math.sin(a) + dy * Math.cos(a)]) {
        expect(v).toBeGreaterThan(-1e-9)
        expect(v).toBeLessThan(1 + 1e-9)
      }
    }
    const [mixed] = roughLayout(parse('⿿[45]⿿[90]⿰木口').tree)
    expect([mixed.turn, mixed.lean]).toEqual([90, 45])
  })
  it('counts the parts under it and the same angle written another way', () => {
    const index = componentIndex(new Map([['甲', ['⿿[90]⿰木口']]]))
    expect(index.search('木口').items).toContain('甲')
    const search = createSearch(new Map([['甲', ['⿰⿿[90]足⿿[90]足']], ['乙', ['⿰⿿[90]足⿿足']]]))
    const twice = text => search.unknownStructure(text).hits.map(hit => hit.char)
    expect(twice('⿰⿿[90]足⿿[-270]足')).toEqual(['甲'])
    expect(twice('⿰⿿[90]足⿿足')).toEqual(['乙'])
  })

  it('keeps Latin parts of a replacement as typed', () => {
    expect(unaliasReplacementInput('🔄⿿[90]⿰LRLX')).toBe('🔄⿿[90]⿰LRLX')
    expect(unaliasReplacementInput('🔄[1]⿰LRLX')).toBe('🔄[1]⿰LRLX')
  })
})
