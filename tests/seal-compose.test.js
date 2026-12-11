import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { compose, unicodeSource } from '@han-compose/composer'
import { smallSealSource, smallSealTemplatesSource } from '@han-compose/composer/small-seal'
import { babelStoneAdapter, createSealAssociations, hanToSealIds, hasNonSealLeaf, parseIdsTable, replaceSealLeaf } from '../src/adapter/index.js'
import { parse } from '../src/core/ids.js'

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

  it('detects non-Small-Seal leaves and replaces specific resolved leaves by index', () => {
    expect(hasNonSealLeaf(parse('⿰月干').tree)).toBe(true)
    expect(hasNonSealLeaf(parse('⿰\u{3E37E}\u{3D6BC}').tree)).toBe(false)
    expect(hasNonSealLeaf(parse('⿰⬚\u{3E37E}').tree)).toBe(false)

    // Duplicate leaves: replacing index 1 leaves index 0 intact.
    expect(replaceSealLeaf('⿰\u{3E37E}\u{3E37E}', 1, '\u{3DBC8}')).toBe('⿰\u{3E37E}\u{3DBC8}')
    // Empty slot before resolved leaf: resolved index 0 targets the first non-null leaf.
    expect(replaceSealLeaf('⿰⬚\u{3E37E}', 0, '\u{3DBC8}')).toBe('⿰⬚\u{3DBC8}')
    expect(replaceSealLeaf('⿰\u{3E37E}\u{3D6BC}', 5, '\u{3DBC8}')).toBe(null)
    // Open sequence with an earlier empty slot still expands later unmapped leaves.
    const openExpand = hanToSealIds('⿰⬚叹', assoc, { expand })
    expect(openExpand.complete).toBe(false)
    expect(openExpand.sequence).toBe('⿰⬚⿰\u{3D374}\u{3D888}')
  })

  it('exposes convertToSeal on babelStoneAdapter when sealAssociations is supplied', async () => {
    const adapter = babelStoneAdapter({ sealAssociations: assocDoc, table: babelTable })
    const result = await adapter.convertToSeal('⿰月干')
    expect(result?.reconstructed).toBe(true)
    expect(result?.complete).toBe(true)
    expect(result?.leaves[0]?.alternatives).toContain('\u{3DBC8}')
  })

  it('surfaces slot-matched Sealie positional templates (&SEAL-...;) and composes them via @han-compose/composer', async () => {
    const clothesJade = hanToSealIds('⿰衣玉', assoc)
    expect(clothesJade.complete).toBe(true)
    const tplAlt = clothesJade.leaves[0]?.alternatives.find(a => a.startsWith('&SEAL-300-3E7B5-left-'))
    expect(tplAlt).toBeDefined()

    const swapped = replaceSealLeaf(clothesJade.sequence, 0, /** @type {string} */ (tplAlt))
    expect(swapped).toBe(`⿰${tplAlt}${clothesJade.leaves[1]?.char}`)
    expect(hasNonSealLeaf(parse(/** @type {string} */ (swapped), { open: true }).tree)).toBe(false)

    const source = smallSealTemplatesSource({ fallback: smallSealSource({ fallback: unicodeSource() }) })
    const drawn = await compose(source, /** @type {string} */ (swapped))
    expect(drawn.d.length).toBeGreaterThan(200)
    expect(drawn.stroke).toEqual([40, 40])

    // Long (>48-char) Sealie template entities also parse cleanly in ids-input's tokenizer.
    const longEntity = '&SEAL-119-3DAB3-left-v4-reviewed-ordinary-left-bird-eight-path-connected-body;'
    expect(parse(`⿰${longEntity}\u{3D06D}`, { open: true }).problem).toBeUndefined()
  })
})
