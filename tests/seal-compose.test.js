import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { compose, unicodeSource } from '@han-compose/composer'
import { smallSealSource } from '@han-compose/composer/small-seal'
import { createSealAssociations, hanToSealIds, parseIdsTable } from '../src/adapter/index.js'

const assocDoc = JSON.parse(
  gunzipSync(readFileSync(new URL('../data/seal-component-associations.json.gz', import.meta.url))).toString('utf8'),
)
const assoc = createSealAssociations(assocDoc)
const babelTable = parseIdsTable(
  gunzipSync(readFileSync(new URL('../data/babelstone-ids.tsv.gz', import.meta.url))).toString('utf8'),
)
const expand = han => babelTable.get(han)?.map(s => s.text)

describe('hanToSealIds', () => {
  it('disambiguates 阝 by left/right slot (阜 vs 邑) and flags reconstructed output', () => {
    const left = hanToSealIds('⿰阝可', assoc)
    expect(left.reconstructed).toBe(true)
    expect(left.complete).toBe(true)
    expect(left.leaves[0]?.seal).toBe('u:3FB00')
    expect(left.leaves[0]?.via).toBe('阜')

    const right = hanToSealIds('⿰可阝', assoc)
    expect(right.complete).toBe(true)
    expect(right.leaves[1]?.seal).toBe('u:3E232')
    expect(right.leaves[1]?.via).toBe('邑')
  })

  it('converts positional forms and surfaces many-to-many alternatives (e.g. 月 → 肉)', () => {
    const waterDragon = hanToSealIds('⿰氵龍', assoc)
    expect(waterDragon.complete).toBe(true)
    expect(waterDragon.leaves[0]?.seal).toBe('u:3EF5E')
    expect(waterDragon.leaves[0]?.basis).toBe('component-form')

    const moonPart = hanToSealIds('⿰月干', assoc)
    expect(moonPart.complete).toBe(true)
    expect(moonPart.leaves[0]?.seal).toBe('u:3E37E')
    expect(moonPart.leaves[0]?.ambiguous).toBe(true)
    expect(moonPart.leaves[0]?.alternatives).toContain('\u{3DBC8}') // 肉
  })

  it('recursively expands unmapped Han components and renders unencoded Small Seal via @han-compose/composer', async () => {
    // Unencoded Small Seal characters from the 9-edition seal-full table:
    // 𥁰 = ⿱囧皿, 𪚪 = ⿰夕龜, 𠼡 = ⿹𢏚叹 (recursively expands 叹 → ⿰口又)
    const bowl = hanToSealIds('⿱囧皿', assoc, { expand })
    expect(bowl.complete).toBe(true)
    expect(bowl.reconstructed).toBe(true)

    const turtle = hanToSealIds('⿰夕龜', assoc, { expand })
    expect(turtle.complete).toBe(true)

    const sigh = hanToSealIds('⿹𢏚叹', assoc, { expand })
    expect(sigh.complete).toBe(true)
    expect(sigh.sequence).toBe('⿹\u{3F915}⿰\u{3D374}\u{3D888}')

    const source = smallSealSource({ fallback: unicodeSource() })
    for (const seq of [bowl.sequence, turtle.sequence, sigh.sequence]) {
      const drawn = await compose(source, seq)
      expect(drawn.d.length).toBeGreaterThan(100)
    }
  })

  it('leaves unmapped leaves as ⬚ with complete=false and handles cycles safely', () => {
    const partial = hanToSealIds('⿰氵A', assoc, { expand: () => ['⿰A一'] })
    expect(partial.complete).toBe(false)
    expect(partial.reconstructed).toBe(true)
    expect(partial.sequence).toBe('⿰\u{3EF5E}⬚')
    expect(partial.leaves[1]?.tier).toBe('unresolved')
  })
})
