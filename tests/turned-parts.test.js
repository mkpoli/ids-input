import { describe, expect, it } from 'bun:test'
import { parse, turnAngle, write } from '../src/core/ids.js'
import { exportIds } from '../src/core/ids-dialects.js'
import { unalias } from '../src/core/aliases.js'
import { roughLayout } from '../src/core/preview.js'

const index = { version: 1, partOf: () => null, partIdOf: () => null }

describe('an angle after ⿿', () => {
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
})
