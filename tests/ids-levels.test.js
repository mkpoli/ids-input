// @ts-check
import { describe, expect, it } from 'bun:test'
import { idsAtLevel, idsLevels } from '../src/core/ids-levels.js'

describe('three-level IDS representation (detailed / plain / structure)', () => {
  it('keeps positional forms in plain and folds them to base components in structure', () => {
    expect(idsLevels('⿱𥫗允')).toEqual({
      detailed: '⿱𥫗允',
      plain: '⿱𥫗允',
      structure: '⿱竹允',
    })
    expect(idsLevels('⿰𧾷夾')).toEqual({
      detailed: '⿰𧾷夾',
      plain: '⿰𧾷夾',
      structure: '⿰足夾',
    })
    expect(idsLevels('⿰氵⿱艹\uFE00木')).toEqual({
      detailed: '⿰氵⿱艹\uFE00木',
      plain: '⿰氵⿱艹木',
      structure: '⿰水⿱艸木',
    })
    expect(idsLevels('⿰扌木')).toEqual({
      detailed: '⿰扌木',
      plain: '⿰扌木',
      structure: '⿰手木',
    })
    expect(idsLevels('⿺辶禺')).toEqual({
      detailed: '⿺辶禺',
      plain: '⿺辶禺',
      structure: '⿺辵禺',
    })
  })

  it('preserves real full-form characters identically across all three levels', () => {
    expect(idsLevels('⿱竹⿰竹竹')).toEqual({
      detailed: '⿱竹⿰竹竹',
      plain: '⿱竹⿰竹竹',
      structure: '⿱竹⿰竹竹',
    })
  })

  it('folds Unicode radical code points and compatibility forms in plain, and chains to base in structure', () => {
    expect(idsLevels('⿱⺮允')).toEqual({
      detailed: '⿱⺮允',
      plain: '⿱𥫗允',
      structure: '⿱竹允',
    })
    expect(idsLevels('⿰⺡⿱艹木')).toEqual({
      detailed: '⿰⺡⿱艹木',
      plain: '⿰氵⿱艹木',
      structure: '⿰水⿱艸木',
    })
  })

  it('folds simplified radicals and IRG UCV Level-1 variants in structure while skipping ambiguous 䒑', () => {
    expect(idsLevels('⿰讠兑')).toEqual({
      detailed: '⿰讠兑',
      plain: '⿰讠兑',
      structure: '⿰言兌',
    })
    expect(idsLevels('⿰糹内')).toEqual({
      detailed: '⿰糹内',
      plain: '⿰糹内',
      structure: '⿰糸內',
    })
    expect(idsLevels('⿰戸斤')).toEqual({
      detailed: '⿰戸斤',
      plain: '⿰戸斤',
      structure: '⿰戶斤',
    })
    // 䒑 is skipped per IRG UCV entry 23 (前/羊/益).
    expect(idsAtLevel('⿱䒑木', 'structure')).toBe('⿱䒑木')
    // Unicode 4.1 BMP-tail duplicate-encoded components fold to canonical Ext. A/B components.
    expect(idsLevels('⿰龺一')).toEqual({ detailed: '⿰龺一', plain: '⿰龺一', structure: '⿰𠦝一' })
    expect(idsLevels('⿱龻邑')).toEqual({ detailed: '⿱龻邑', plain: '⿱龻邑', structure: '⿱䜌邑' })
  })

  it('is position-aware and never throws on incomplete or empty input', () => {
    expect(idsAtLevel('⿱木𥫗', 'structure')).toBe('⿱木𥫗')
    expect(idsAtLevel('⿰木氺', 'structure')).toBe('⿰木氺')
    expect(idsAtLevel('⿱木氺', 'structure')).toBe('⿱木水')
    expect(idsAtLevel('⿰⺡H木', 'plain')).toBe('⿰氵木')
    expect(idsAtLevel('⿰⺡H木', 'structure')).toBe('⿰水木')
    expect(idsAtLevel('⿰⺟⻳', 'plain')).toBe('⿰母龟')
    expect(idsAtLevel('⿱帶木', 'structure')).toBe('⿱帶木')
    expect(idsAtLevel('', 'structure')).toBe('')
    expect(idsAtLevel('⿱竹', 'structure')).toBe('⿱竹')
  })
})
