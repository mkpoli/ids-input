import { describe, expect, it } from 'bun:test'
import { partKey, grassShape } from '@han-compose/composer/variants'

describe('Part-index wiring in IDS Workshop', () => {
  it('resolves 卝 to inward grass ⻀ via partKey for the grass radical chooser', () => {
    expect(grassShape(partKey('卝'))).toBe('⻀')
    expect(grassShape(partKey('⻀'))).toBe('⻀')
    expect(grassShape(partKey('⺿'))).toBe('⺿')
    expect(grassShape(partKey('艹'))).toBe('艹')
    expect(grassShape(partKey('木'))).toBeUndefined()
  })
})
