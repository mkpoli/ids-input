import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { babelStoneAdapter, parseIdsTable } from '../src/adapter/babelstone.js'
import { createSearch, localReassociations, parse, reassociateTrees, recursiveAlternatives, splitEnclosureRewrites, write } from '../src/core/index.js'

const MINI_TABLE = parseIdsTable([
  '尼\t⿸尸匕(G)',
  '旨\t⿱匕日(G)',
  '㞓\t⿸尸旨(GT)',
  '床\t⿸广木(G)',
  '林\t⿰木木(G)',
  '麻\t⿸广林(G)',
  '摩\t⿸麻手(G)',
  '𣛕\t⿲木木木(G)',
  '昌\t⿱日日(G)',
  '𣊫\t⿳日日日(G)',
  '士\t⿱十一(G)',
  '土\t⿱十一(G)',
  '吉\t⿱士口(G)',
  '𠮷\t⿱土口(G)',
  '假\t⿰亻㞓(G)',
  '吕\t⿱口口(G)',
  '吅\t⿰口口(G)',
  '㗊\t⿱吅吅(G)',
  '炎\t⿱火火(G)',
  '燚\t⿰炎炎(G)',
  '甲\t⿳一昌一(G)',
  '乙\t⿸尸⿳匕日一(G)',
  '丙\t⿻⿻木一日(G)',
  '行\t⿰彳亍(G)',
  '術\t⿲彳朮亍(G)',
  '衣\t⿱亠𧘇(G)',
  '衷\t⿳亠中𧘇(G)',
  '街\t⿴行圭(G)',
  '衍\t⿰彳𣲇(G)',
  '𣲇\t⿰氵亍(G)',
  '哀\t⿱亠𠮛(G)',
  '𠮛\t⿱口𧘇(G)',
].join('\n'))

const expandFrom = table => char => {
  const out = []
  for (const { text } of table.get(char) ?? []) {
    const p = parse(text).tree
    if (p && typeof p !== 'string') out.push(p)
  }
  return out
}

describe('structural reassociation', () => {
  it('reassociates left-nested and right-nested enclosures symmetrically', () => {
    const expand = expandFrom(MINI_TABLE)
    const leftToRight = localReassociations(parse('⿸尼日').tree, expand).map(write)
    expect(leftToRight).toEqual(['⿸尸⿱匕日', '⿸尸⿰匕日', '⿸尸⿸匕日'])

    const rightToLeft = localReassociations(parse('⿸尸旨').tree, expand).map(write)
    expect(rightToLeft).toEqual(['⿸⿸尸匕日'])
  })

  it('reassociates same-axis horizontal and vertical groupings', () => {
    const expand = expandFrom(MINI_TABLE)
    expect(localReassociations(parse('⿰林木').tree, expand).map(write)).toEqual(['⿲木木木', '⿰木⿰木木', '⿴⿰木木木'])
    expect(localReassociations(parse('⿲木木木').tree, expand).map(write)).toEqual(['⿰⿰木木木', '⿰木⿰木木', '⿴⿰木木木'])
    expect(localReassociations(parse('⿱昌日').tree, expand).map(write)).toEqual(['⿳日日日', '⿱日⿱日日', '⿴⿱日日日'])
  })

  it('reassociates inside nested child subtrees and respects the limit', () => {
    const expand = expandFrom(MINI_TABLE)
    const nested = reassociateTrees(parse('⿰亻⿸尼日').tree, expand).map(write)
    expect(nested).toContain('⿰亻⿸尸⿱匕日')
    expect(reassociateTrees(parse('⿸尼日').tree, expand, { limit: 2 })).toHaveLength(2)
  })

  it('leaves noted or marked nodes untouched', () => {
    const expand = expandFrom(MINI_TABLE)
    expect(localReassociations(parse('⿸[1:]尼日').tree, expand)).toEqual([])
  })

  it('reassociates 4-part same-axis groupings, 2x2 grids, 3-part enclosure inners, and ⿻ chains', () => {
    const expand = expandFrom(MINI_TABLE)
    expect(localReassociations(parse('⿱⿱一日⿱日一').tree, expand).map(write)).toContain('⿳一⿱日日一')
    expect(localReassociations(parse('⿰吕吕').tree, expand).map(write)).toContain('⿱⿰口口⿰口口')
    expect(localReassociations(parse('⿸尼⿱日一').tree, expand).map(write)).toContain('⿸尸⿳匕日一')
    expect(localReassociations(parse('⿸尸⿳匕日一').tree, expand).map(write)).toEqual(['⿸⿸尸匕⿱日一', '⿸⿸尸⿱匕日一'])
    expect(localReassociations(parse('⿻木⿻一日').tree, expand).map(write)).toEqual(['⿻⿻木一日'])
  })

  it('opens a split ⿴ frame into a three-part row or column, binary equivalents, and back', () => {
    const expand = expandFrom(MINI_TABLE)
    expect(localReassociations(parse('⿴行朮').tree, expand).map(write)).toEqual(['⿲彳朮亍', '⿰⿰彳朮亍', '⿰彳⿰朮亍'])
    expect(localReassociations(parse('⿴衣中').tree, expand).map(write)).toEqual(['⿳亠中𧘇', '⿱⿱亠中𧘇', '⿱亠⿱中𧘇'])
    expect(localReassociations(parse('⿴⿰木火水').tree, expand).map(write)).toEqual(['⿲木水火', '⿰⿰木水火', '⿰木⿰水火'])
    expect(localReassociations(parse('⿴⿱木火水').tree, expand).map(write)).toEqual(['⿳木水火', '⿱⿱木水火', '⿱木⿱水火'])
    expect(localReassociations(parse('⿲彳圭亍').tree, expand).map(write)).toContain('⿴⿰彳亍圭')
    expect(localReassociations(parse('⿰彳⿰圭亍').tree, expand).map(write)).toContain('⿴⿰彳亍圭')
    expect(localReassociations(parse('⿰⿰彳圭亍').tree, expand).map(write)).toContain('⿴⿰彳亍圭')
    expect(localReassociations(parse('⿱亠⿱中𧘇').tree, expand).map(write)).toContain('⿴⿱亠𧘇中')
    expect(localReassociations(parse('⿱⿱亠中𧘇').tree, expand).map(write)).toContain('⿴⿱亠𧘇中')
    expect(localReassociations(parse('⿴口木').tree, expand)).toEqual([])
  })

  it('rewrites arbitrary split full-enclosure nodes ⿴(⿰/⿱AB)C ↔ ⿲/⿳ACB without expansion', () => {
    expect(splitEnclosureRewrites(parse('⿴⿰木火水').tree).map(write)).toEqual(['⿲木水火'])
    expect(splitEnclosureRewrites(parse('⿴⿱木火水').tree).map(write)).toEqual(['⿳木水火'])
    expect(splitEnclosureRewrites(parse('⿲木水火').tree).map(write)).toEqual(['⿴⿰木火水'])
    expect(splitEnclosureRewrites(parse('⿳木水火').tree).map(write)).toEqual(['⿴⿱木火水'])
    expect(splitEnclosureRewrites(parse('⿴⿰⿱口口土水').tree).map(write)).toEqual(['⿲⿱口口水土'])
    expect(splitEnclosureRewrites(parse('⿴[1]⿰木火水').tree)).toEqual([])
  })
})

describe('reassociated encoded lookup and search', () => {
  const adapter = babelStoneAdapter({ table: MINI_TABLE, worker: false })

  it('resolves ⿸尼日 to 㞓 (⿸尸旨) and handles symmetric and nested forms', async () => {
    expect(await adapter.encoded('⿸尼日')).toEqual(['㞓'])
    expect(await adapter.encoded('⿸床木')).toEqual(['麻'])
    expect(await adapter.encoded('⿸广⿱林手')).toEqual(['摩'])
    expect(await adapter.encoded('⿰林木')).toEqual(['𣛕'])
    expect(await adapter.encoded('⿱昌日')).toEqual(['𣊫'])
    expect(await adapter.encoded('⿰亻⿸尼日')).toEqual(['假'])
    expect(await adapter.encoded('⿰吕吕')).toEqual(['㗊'])
    expect(await adapter.encoded('⿱⿰火火⿰火火')).toEqual(['燚'])
    expect(await adapter.encoded('⿱⿱一日⿱日一')).toEqual(['甲'])
    expect(await adapter.encoded('⿸尼⿱日一')).toEqual(['乙'])
    expect(await adapter.encoded('⿻木⿻一日')).toEqual(['丙'])
    expect(await adapter.encoded('⿴行朮')).toEqual(['術'])
    expect(await adapter.encoded('⿴衣中')).toEqual(['衷'])
    expect(await adapter.encoded('⿲彳圭亍')).toEqual(['街'])
    expect(await adapter.encoded('⿰彳⿰圭亍')).toEqual(['街'])
    expect(await adapter.encoded('⿰⿰彳圭亍')).toEqual(['街'])
    expect(await adapter.encoded('⿴行氵')).toEqual(['衍'])
    expect(await adapter.encoded('⿴衣口')).toEqual(['哀'])
    expect(await adapter.encoded('⿴⿰彳亍朮')).toEqual(['術'])
    expect(await adapter.encoded('⿴⿱亠𧘇中')).toEqual(['衷'])
  })

  it('prefers direct matches without falling back to reassociation', async () => {
    expect(await adapter.encoded('⿱士口')).toEqual(['吉'])
    expect(await adapter.encoded('⿱土口')).toEqual(['𠮷'])
  })

  it('finds 㞓 from ⿸尼日 in IDS search and structural search', async () => {
    const search = createSearch(new Map([...MINI_TABLE].map(([c, seqs]) => [c, seqs.map(s => s.text)])))
    expect(search.search('⿸尼日').hits.map(h => h.char)).toEqual(['㞓', '假'])
    expect(search.search('⿸床木').hits.map(h => h.char)).toEqual(['麻', '摩'])
    expect(search.structure('⿸尼日').hits.map(h => h.char)).toEqual(['㞓'])
  })

  it('reaches 㞓 and ⿸尸旨 in recursiveAlternatives for ⿸尼日', async () => {
    const seen = []
    for await (const ev of recursiveAlternatives(parse('⿸尼日').tree, adapter, { maxResults: 30, maxDepth: 3 })) {
      if (ev.type === 'alternative') seen.push(write(ev.tree))
    }
    expect(seen).toContain('㞓')
    expect(seen).toContain('⿸尸旨')
  })

  it('rewrites arbitrary ⿴(⿰/⿱AB)C ↔ ⿲/⿳ACB in recursiveAlternatives', async () => {
    const seenLr = []
    for await (const ev of recursiveAlternatives(parse('⿴⿰木火水').tree, adapter, { maxResults: 20, maxDepth: 2 })) {
      if (ev.type === 'alternative') seenLr.push(write(ev.tree))
    }
    expect(seenLr).toContain('⿲木水火')

    const seenTb = []
    for await (const ev of recursiveAlternatives(parse('⿴⿱木火水').tree, adapter, { maxResults: 20, maxDepth: 2 })) {
      if (ev.type === 'alternative') seenTb.push(write(ev.tree))
    }
    expect(seenTb).toContain('⿳木水火')

    const seenRev = []
    for await (const ev of recursiveAlternatives(parse('⿲彳圭亍').tree, adapter, { maxResults: 20, maxDepth: 2 })) {
      if (ev.type === 'alternative') seenRev.push(write(ev.tree))
    }
    expect(seenRev).toContain('⿴⿰彳亍圭')
    expect(seenRev).toContain('⿴行圭')
  })

  it('resolves ⿸尼日 to 㞓 and 2x2 grids against the shipped BabelStone IDS table', async () => {
    const tsv = gunzipSync(readFileSync(new URL('../data/babelstone-ids.tsv.gz', import.meta.url))).toString('utf8')
    const shipped = babelStoneAdapter({ table: parseIdsTable(tsv, 'babelstone'), worker: false })
    expect(await shipped.encoded('⿸尼日')).toEqual(['㞓'])
    expect((await shipped.findByIds('⿸尼日', { limit: 5 })).hits.map(h => h.char)).toContain('㞓')
    expect(await shipped.encoded('⿰吕吕')).toEqual(['㗊'])
    expect(await shipped.encoded('⿱⿰火火⿰火火')).toEqual(['燚'])
    expect(await shipped.encoded('⿰⿱月月⿱月月')).toEqual(['朤'])
    expect(await shipped.encoded('⿰昌昌')).toEqual(['𣊫'])
    expect(await shipped.encoded('⿱昍昍')).toEqual(['𣊭'])
    expect(await shipped.encoded('⿴行朮')).toEqual(['術'])
    expect(await shipped.encoded('⿴行圭')).toEqual(['街'])
    expect(await shipped.encoded('⿴衣果')).toEqual(['裹'])
  })
})
