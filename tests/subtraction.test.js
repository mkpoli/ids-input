import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { normalizeSubtractions, normalizeSubtractionText, subtractionRemainders } from '../src/core/subtraction.js'
import { parse, write } from '../src/core/ids.js'
import { createSearch } from '../src/core/search.js'
import { createStructuralSearch } from '../src/core/structural-search.js'
import { recursiveAlternatives } from '../src/core/recursive-alternatives.js'

// A small decomposition table; the characters stand for their BabelStone descriptions.
const DESCRIPTIONS = {
  軍: ['⿱冖車'], 輝: ['⿰光軍'], 光: ['⿱⺌兀'], 車: ['⿻亘丨'], 木: ['⿻十八'], 口: ['口'],
  甲: ['⿰甲乙'], 乙: ['⿱甲口'],
}
/** @param {string} char */
const decomposition = char => DESCRIPTIONS[char] ?? []
/** @param {string} text */
const tree = text => {
  const result = parse(text, { open: true })
  if (result.problem) throw new Error(result.problem)
  return result.tree
}
/** @param {Part} part */
const normalized = part => write(normalizeSubtractions(part, decomposition))

describe('subtraction normalization', () => {
  it('reads ㇯軍車 as 冖, because 軍 is ⿱冖車', () => {
    expect(normalized(tree('㇯軍車'))).toBe('冖')
    expect(subtractionRemainders(tree('軍'), '車', decomposition).map(write)).toEqual(['冖'])
  })

  it('normalizes a subtraction inside a larger description', () => {
    expect(normalized(tree('⿰光㇯軍車'))).toBe('⿰光冖')
    expect(normalizeSubtractionText('⿰光㇯軍車', decomposition)).toBe('⿰光冖')
  })

  it('follows descriptions recursively', () => {
    expect(normalized(tree('㇯輝車'))).toBe('⿰光冖')
  })

  it('takes the occurrence out of its own node', () => {
    expect(normalized(tree('㇯⿰⿱艹木口木'))).toBe('⿰艹口')
    expect(normalized(tree('㇯⿰木木木'))).toBe('木')
  })

  it('leaves a subtraction the descriptions do not resolve', () => {
    expect(normalized(tree('㇯軍光'))).toBe('㇯軍光')
    expect(normalizeSubtractionText('㇯軍光', decomposition)).toBe('㇯軍光')
  })

  it('leaves one that would take the whole description away', () => {
    expect(normalized(tree('㇯軍軍'))).toBe('㇯軍軍')
  })

  it('leaves a node whose operator cannot be written with the parts that remain', () => {
    expect(normalized(tree('㇯⿲木口木口'))).toBe('㇯⿲木口木口')
  })

  it('keeps drafts and undecided operands as typed', () => {
    expect(normalizeSubtractionText('⿰光㇯軍', decomposition)).toBe('⿰光㇯軍')
    expect(normalizeSubtractionText('㇯⬚軍', decomposition)).toBe('㇯⬚軍')
    expect(normalizeSubtractionText('光', decomposition)).toBe('光')
  })

  it('does not read a description that is itself a subtraction as parts', () => {
    const described = { 乌: ['㇯鸟丶'], 鸟: ['⿱一鸟'] }
    expect(normalizeSubtractionText('㇯乌丶', char => described[char] ?? [])).toBe('㇯乌丶')
  })

  it('does not resolve a placeholder or a target carrying one', () => {
    expect(normalizeSubtractionText('㇯甲？', char => ({ 甲: ['⿱？木'] })[char] ?? [])).toBe('㇯甲？')
    expect(normalizeSubtractionText('⿰光㇯甲木', char => ({ 甲: ['⿱？木'] })[char] ?? [])).toBe('⿰光㇯甲木')
  })

  it('takes whole parts in description order (zi.tools IDS Extension §6.7)', () => {
    const described = { 品: ['⿱口吅'], 吅: ['⿰口口'] }
    const read = text => normalizeSubtractionText(text, char => described[char] ?? [])
    expect(read('㇯品口')).toBe('吅')
    expect(read('㇯[1]品口')).toBe('⿱口口')
    expect(read('㇯[2]品口')).toBe('⿱口口')
    expect(read('⿰木㇯[2]品口')).toBe('⿰木⿱口口')
  })

  it('leaves an index past the last occurrence, or one that is no number', () => {
    const described = { 品: ['⿱口吅'], 吅: ['⿰口口'] }
    expect(normalizeSubtractionText('㇯[3]品口', char => described[char] ?? [])).toBe('㇯[3]品口')
    expect(subtractionRemainders(tree('品'), '口', char => described[char] ?? [], { index: 3 })).toEqual([])
  })

  it('neither counts nor takes the strokes of a stroke chain', () => {
    // 日 is 口 drawn as a chain with 一 inside: ㇯日一 is the chain, which reads as the 口 it names.
    const described = { 日: ['⿴#(-丨𠃍-一z)一'] }
    expect(normalizeSubtractionText('㇯[1]日一', char => described[char] ?? [])).toBe('㇯[1]日一')
    expect(normalizeSubtractionText('㇯日一', char => described[char] ?? [])).toBe('口')
  })

  it('counts through the spelling of a character that shows the most occurrences', () => {
    // 尖 is also written ⿱𡭔大, which shows no 小: that spelling does not shift the count.
    const described = { 尜: ['⿱小尖'], 尖: ['⿱𡭔大', '⿱小大'] }
    const read = text => normalizeSubtractionText(text, char => described[char] ?? [])
    expect(read('㇯尜小')).toBe('尖')
    expect(read('㇯[1]尜小')).toBe('⿱小大')
  })

  it('does not take a stroke chain out whole', () => {
    // A chain the grammar does not name stays a chain (a named one reads as its character).
    const described = { 甲: ['⿴#(-丨𠃍x0)一'] }
    expect(subtractionRemainders(tree('甲'), '#(-丨𠃍x0)', char => described[char] ?? [], { index: 0 })).toEqual([])
    expect(subtractionRemainders(tree('甲'), '#(-丨𠃍x0)', char => described[char] ?? [])).toEqual([])
    expect(subtractionRemainders(tree('甲'), '一', char => described[char] ?? [], { index: 0 })).toEqual([])
  })

  it('offers each occurrence without an index, and the named one with it', () => {
    const described = { 品: ['⿱口吅'], 吅: ['⿰口口'] }
    const describe = char => described[char] ?? []
    expect(subtractionRemainders(tree('品'), '口', describe).map(write)).toEqual(['吅', '⿱口口'])
    expect(subtractionRemainders(tree('品'), '口', describe, { index: 2 }).map(write)).toEqual(['⿱口口'])
  })

  it('stops on a cycle of descriptions', () => {
    const cyclic = { 甲: ['⿰甲乙'], 乙: ['⿱甲口'] }
    const result = normalizeSubtractions(tree('㇯甲口'), char => cyclic[char] ?? [])
    expect(write(result)).toBe('⿰甲甲')
  })
})

// Numbered strokes whose place in the description differs from the writing order, or is not known.
const STROKE_SUBTRACTIONS = [
  '㇯[1]丘一', '㇯[3]亘一', '㇯[1]甬丨', '㇯[2]義丿', '㇯[1]舌一',
  '㇯[4]華丨', '㇯[1]妾一', '㇯[1]要一', '㇯[1]豕㇒', '㇯[1]耳一',
  '㇯[3]冓丨', '㇯[1]心丶', '㇯[2]心丶', '㇯[1]戍㇒', '㇯[1]兵㇒',
  '㇯[2]納丶', '㇯[1]身㇒', '㇯[0]玄丶', '㇯[0]充丶', '㇯[0]廣丶',
  '㇯[0]王一', '㇯[1]王一', '㇯[2]王一', '㇯[0]日一', '㇯[1]日一',
  '㇯[1]老㇒', '㇯[3]垂一', '㇯[0]丘一', '㇯[0]耳一',
]

describe('single-stroke subtraction', () => {
  // Use the corpus's actual descriptions, including alternate readings and stroke chains.
  const corpus = JSON.parse(gunzipSync(readFileSync(new URL('../data/ids-corpus.json.gz', import.meta.url))))
  const { columns, rows } = corpus.descriptions
  const subject = columns.indexOf('subject'), text = columns.indexOf('text'), status = columns.indexOf('status')
  const descriptions = new Map()
  for (const row of rows) {
    const match = /^ucs:([0-9A-F]+)$/i.exec(row[subject])
    if (!match || row[status] !== 'ready') continue
    const char = String.fromCodePoint(parseInt(match[1], 16))
    if (!descriptions.has(char)) descriptions.set(char, [])
    descriptions.get(char).push(row[text])
  }
  const describe = char => descriptions.get(char) ?? []

  it.each(STROKE_SUBTRACTIONS)('preserves %s with corpus descriptions', sequence => {
    const { parts: [from, take], note } = tree(sequence)
    expect(describe(from).length).toBeGreaterThan(0)
    expect(normalizeSubtractionText(sequence, describe)).toBe(sequence)
    expect(normalizeSubtractionText(`⿰木${sequence}`, describe)).toBe(`⿰木${sequence}`)
    expect(subtractionRemainders(from, take, describe, { index: Number(note) })).toEqual([])
  })

  it.each(['㇯丘一', '㇯華丨', '㇯玄丶', '㇯充丶', '㇯兵㇒', '㇯戍㇒', '㇯王一'])('preserves %s, where several strokes fit', sequence => {
    expect(normalizeSubtractionText(sequence, describe)).toBe(sequence)
  })

  it.each([['㇯鸟丶', '乌'], ['㇯弋丶', '𫠠'], ['㇯戈丶', '𭠍'], ['㇯豕一', '𧰨'], ['㇯日一', '囗']])('reads %s as %s, where one stroke fits', (sequence, left) => {
    expect(normalizeSubtractionText(sequence, describe)).toBe(left)
  })

  it('counts a stroke written in two ways as two', () => {
    const read = char => ({ 甲: ['⿰㇒⿱口丿'] })[char] ?? []
    expect(subtractionRemainders('甲', '㇒', read)).toEqual([])
    expect(subtractionRemainders('甲', '口', read).map(write)).toEqual(['⿰㇒丿'])
  })

  it('takes a numbered stroke in none of its spellings', () => {
    for (const take of ['㇐', '一', '⼀', '丨', '丶', '丿', '乙', '亅', '乚', '𠃌', '𠃍', '𠃊', '𠄌', '乛', '#(H)']) {
      const read = char => char === '甲' ? [`⿰${take}口`] : []
      const sequence = `㇯[0]甲${take}`
      expect(normalizeSubtractionText(sequence, read)).toBe(sequence)
      expect(subtractionRemainders('甲', tree(take), read).map(write)).toEqual(['口'])
    }
  })
})

describe('stroke subtraction callers', () => {
  const described = { 王: ['⿱一土'], 土: ['⿱十一'], 十: ['⿻一丨'] }

  it('does not match a description with the wrong stroke removed', () => {
    const search = createSearch(new Map(Object.entries({ ...described, 甲: ['⿱一⿱丨一'] })))
    expect(search.search('⿱一⿱丨一').hits.map(hit => hit.char)).toContain('甲')
    expect(search.search('㇯[1]王一').hits).toEqual([])
    expect(search.unknownStructure('㇯[1]王一').hits).toEqual([])
  })

  it('takes a stroke written twice in two descriptions as one', () => {
    const read = char => ({ 甲: ['⿰丿口', '⿰㇒口'], 丿: ['㇒'] })[char] ?? []
    expect(normalizeSubtractionText('㇯甲丿', read)).toBe('口')
  })

  it('finds the subtraction with the same number only', () => {
    const table = new Map(Object.entries({ ...described, 甲: ['㇯[0]王一'], 乙: ['㇯[2]王一'], 丙: ['㇯王一'] }))
    const structural = createStructuralSearch(table)
    expect(structural.search('㇯[1]王一').hits).toEqual([])
    expect(structural.search('㇯[2]王一').hits.map(hit => [hit.char, hit.sequence])).toEqual([['乙', '㇯[2]王一']])
    // Without a number the first is meant.
    expect(structural.search('㇯王一').hits.map(hit => hit.char).sort()).toEqual(['丙', '甲'].sort())
  })

  it('opens no description in the workshop that would hide which stroke goes', async () => {
    const adapter = { structure: async char => ({ ...described, 甲: ['⿰一口', '⿱一一'], 乙: ['⿰丶口'] }[char] ?? []).map(text => ({ text })) }
    const offered = async sequence => {
      const texts = []
      for await (const event of recursiveAlternatives(tree(sequence), adapter)) if (event.type === 'alternative') texts.push(write(event.tree))
      return texts
    }
    for (const sequence of ['㇯王一', '㇯[1]王一', '㇯甲一']) expect(await offered(sequence)).toEqual([])
    expect(await offered('㇯乙丶')).toContain('口')
    expect(await offered('⿰王㇯甲一')).toContain('⿰⿱一土㇯甲一')
  })
})
