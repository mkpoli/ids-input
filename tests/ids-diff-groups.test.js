import { describe, expect, test } from 'bun:test'
import { PALETTE_SIZE, groupColorVar, groupRowSequences } from '../demo/lib/ids-diff-groups.js'

describe('groupRowSequences', () => {
  test('assigns the same group index to identical descriptions and distinct indices to differing ones', () => {
    const map = groupRowSequences([
      ['王'],
      ['⿱一土'],
      ['⿱一.土.', '⿱一.土t'],
      ['⿱一土', '⿱干一', '⿻工一'],
      ['⿱一土', '⿱干一', '⿻工一'],
    ])
    // '⿱一土' appears in 3 cells -> primary group 0
    expect(map.get('⿱一土')).toBe(0)
    // '⿱干一' and '⿻工一' appear in 2 cells each -> groups 1 and 2 in first-appearance order
    expect(map.get('⿱干一')).toBe(1)
    expect(map.get('⿻工一')).toBe(2)
    // Unique descriptions get distinct indices after shared ones
    const unique = [map.get('王'), map.get('⿱一.土.'), map.get('⿱一.土t')]
    expect(new Set([...map.values()]).size).toBe(map.size)
    expect(unique).toEqual([3, 4, 5])
  })

  test('counts duplicates within the same cell only once', () => {
    const map = groupRowSequences([
      ['⿰亻刄', '⿰亻刄'],
      ['⿰亻刃'],
      ['⿰亻刃'],
    ])
    expect(map.get('⿰亻刃')).toBe(0)
    expect(map.get('⿰亻刄')).toBe(1)
  })

  test('returns CSS variables for palette indices and oklch fallback beyond palette size', () => {
    expect(groupColorVar(0)).toBe('var(--grp-0)')
    expect(groupColorVar(PALETTE_SIZE - 1)).toBe(`var(--grp-${PALETTE_SIZE - 1})`)
    expect(groupColorVar(PALETTE_SIZE)).toMatch(/^oklch\(/)
    expect(groupColorVar(PALETTE_SIZE)).not.toBe(groupColorVar(PALETTE_SIZE + 1))
  })
})
