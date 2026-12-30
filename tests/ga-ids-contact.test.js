// @ts-check
import { describe, expect, it } from 'bun:test'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  awaitsModifier,
  exportIds,
  isGaModifier,
  parse,
  readVariantDescriptions,
  unfinishedModifier,
  withoutGaModifiers,
  write,
  writeDraft,
} from '../src/core/index.js'
import { fromSequence, toSequence } from '../src/document/model.js'
import { changeOperator, replaceNode } from '../src/document/edits.js'
import { treeFromDocument } from '../src/document/project.js'
import { rangeToken, tokens } from '../src/svelte/tokens.js'

describe('GA-IDS [@…] operator modifiers', () => {
  it('parses and round-trips closed-world contact aliases and stroke vectors without stripping explicit [@c]', () => {
    const cases = [
      '⿳亠丷⿵[@ct]冂古',
      '⿳亠丷⿵[@c0]冂古',
      '⿱[@c]丨一',
      '⿰[@c:01]丨二',
      '⿰[@c:010]丨三',
      '⿴[@c:1111]囗十',
      '⿰[@c:?1]丨二',
      '⿰[@c:0-1]丨二',
      '⿳[@c:1/0]土儿土',
      '⿳[@c:1/?]土儿土',
      '⿲[@c:01/0]丨二丨',
      '⿴[1][@c0]囗人',
      '⿵[@cb,align=center]冂古',
    ]
    for (const seq of cases) {
      const parsed = parse(seq)
      expect(parsed.problem).toBeUndefined()
      expect(write(parsed.tree)).toBe(seq)
      expect(writeDraft(parsed.tree)).toBe(seq)
    }

    const parsed = parse('⿴[1][@c0]囗人')
    expect(parsed.tree).toEqual({ op: '⿴', note: '1', ga: '@c0', parts: ['囗', '人'] })
    expect(write(withoutGaModifiers(parsed.tree))).toBe('⿴[1]囗人')
  })

  it('rejects malformed GA modifiers and tracks unfinished typing states', () => {
    expect(isGaModifier('@ct')).toBe(true)
    expect(isGaModifier('@c:01?')).toBe(true)
    expect(isGaModifier('@c:0-1')).toBe(true)
    expect(isGaModifier('@')).toBe(false)
    expect(isGaModifier('@badflag')).toBe(false)
    expect(isGaModifier('ct')).toBe(false)

    expect(unfinishedModifier('⿵[@')).toBe(true)
    expect(unfinishedModifier('⿵[@ct')).toBe(true)
    expect(unfinishedModifier('⿴[1][@c')).toBe(true)
    expect(unfinishedModifier('⿵[@ct]')).toBe(false)
    expect(awaitsModifier('⿵[@c冂古')).toBe(true)
  })

  it('tokenizes [@…] onto its owning operator span for sequence editing', () => {
    const seq = '⿳亠丷⿵[@ct]冂古'
    const spans = tokens(seq)
    expect(spans.length).toBeGreaterThan(0)
    const opTok = spans.find(t => t.text === '⿵[@ct]')
    expect(opTok).toBeDefined()
    expect(opTok?.noteStart).toBeDefined()
    expect(opTok?.noteEnd).toBeDefined()
    if (opTok?.noteStart !== undefined && opTok?.noteEnd !== undefined) {
      expect(rangeToken(spans, opTok.noteStart, opTok.noteEnd)?.path).not.toEqual(opTok.path)
    }
    const rootSpans = tokens('⿵[@ct]冂古')
    const rootOp = rootSpans[0]
    expect(rootOp.text).toBe('⿵[@ct]')
    if (rootOp.noteStart !== undefined && rootOp.noteEnd !== undefined) {
      expect(rangeToken(rootSpans, rootOp.noteStart, rootOp.noteEnd)).toBeNull()
    }
    // Draft with trailing empty slots: modifier attaches only to the operator, never to empty slots.
    const draftSpans = tokens('⿵[@ct]')
    expect(draftSpans[0]).toMatchObject({ text: '⿵[@ct]', start: 0, end: 6 })
    expect(draftSpans[1]).toMatchObject({ text: '', start: 6, end: 6 })
    expect(draftSpans[2]).toMatchObject({ text: '', start: 6, end: 6 })
  })

  it('round-trips [@…] through the layer document model and edits', () => {
    const doc = fromSequence('⿳亠丷⿵[@ct]冂古')
    expect(toSequence(doc.root)).toBe('⿳亠丷⿵[@ct]冂古')
    expect(write(treeFromDocument(doc))).toBe('⿳亠丷⿵[@ct]冂古')

    const replaced = replaceNode(doc, doc.root.id, {
      kind: 'operator',
      op: '⿵',
      ga: '@c0',
      children: [{ kind: 'component', char: '冂' }, { kind: 'component', char: '古' }],
    })
    expect(toSequence(replaced.root)).toBe('⿵[@c0]冂古')

    const changed = changeOperator(replaced, replaced.root.id, '⿰')
    expect(toSequence(changed.root)).toBe('⿰冂古')
  })

  it('differentiates 啇 U+E0100 vs U+E0101 in data/variant-descriptions.tsv.gz', () => {
    const raw = gunzipSync(readFileSync(join(import.meta.dirname, '..', 'data', 'variant-descriptions.tsv.gz'))).toString('utf8')
    const map = readVariantDescriptions(raw)
    expect(map.get('啇\u{E0100}')?.description).toBe('⿳亠丷⿵[@ct]冂古')
    expect(map.get('啇\u{E0101}')?.description).toBe('⿳亠丷⿵[@c0]冂古')
  })
})

describe('exportIds outbound GA-IDS -> zi.tools / 白式 converter', () => {
  it('lowers all 6 Appendix A.2 examples accurately across levels 0, 1, and 2', () => {
    // #5 遮
    expect(exportIds('⿺⻍⿸广⿱龷灬', { dialect: 'bai', level: 0 })).toEqual({ text: '⿺⻍⿸广⿱龷灬', lossy: [] })
    expect(exportIds('⿺⻍⿸广⿱龷灬', { dialect: 'bai', level: 1 })).toEqual({ text: '⿺辶J庶y', lossy: [] })
    expect(exportIds('⿺⻍⿸广⿱龷灬', { dialect: 'bai', level: 2 })).toEqual({ text: '⿺辶J庶y', lossy: [] })

    // #12 啇
    for (const level of /** @type {const} */ ([0, 1, 2])) {
      const res = exportIds('⿳亠丷⿵[@ct]冂古', { dialect: 'bai', level })
      expect(res.text).toBe('⿳亠丷⿵冂古')
      expect(res.lossy.length).toBe(1)
      expect(res.lossy[0].reason).toBe('ga-modifier')
    }

    // #14 团
    const l0Tuan = exportIds('⿴囗才\u{E0101}', { dialect: 'bai', level: 0 })
    expect(l0Tuan.text).toBe('⿴囗才')
    expect(l0Tuan.lossy.length).toBe(1)
    expect(exportIds('⿴囗才\u{E0101}', { dialect: 'bai', level: 1 })).toEqual({ text: '⿴囗才J', lossy: [] })
    expect(exportIds('⿴囗才\u{E0101}', { dialect: 'bai', level: 2 })).toEqual({ text: '⿴囗才J', lossy: [] })

    // #16 叉
    const l0Cha = exportIds('⿴又\u{E0101}丶', { dialect: 'bai', level: 0 })
    expect(l0Cha.text).toBe('⿴又丶')
    expect(l0Cha.lossy.length).toBe(1)
    expect(exportIds('⿴又\u{E0101}丶', { dialect: 'bai', level: 1 })).toEqual({ text: '⿴又K丶', lossy: [] })
    expect(exportIds('⿴又\u{E0101}丶', { dialect: 'bai', level: 2 })).toEqual({ text: '⿴又K丶', lossy: [] })

    // #17 逵
    expect(exportIds('⿺⻌⿳土八工', { dialect: 'bai', level: 0 })).toEqual({ text: '⿺⻌⿳土八工', lossy: [] })
    expect(exportIds('⿺⻌⿳土八工', { dialect: 'bai', level: 1 })).toEqual({ text: '⿺辶⿳土八工', lossy: [] })
    expect(exportIds('⿺⻌⿳土八工', { dialect: 'bai', level: 2 })).toEqual({ text: '⿺辶⿳土八工', lossy: [] })
    expect(exportIds('⿺⻍⿳土儿土', { dialect: 'bai', level: 1 })).toEqual({ text: '⿺辶J坴J', lossy: [] })

    // #18 瓟
    const l0Pao = exportIds('⿺瓜\u{E0101}包', { dialect: 'bai', level: 0 })
    expect(l0Pao.text).toBe('⿺瓜包')
    expect(l0Pao.lossy.length).toBe(1)
    expect(exportIds('⿺瓜\u{E0101}包', { dialect: 'bai', level: 1 })).toEqual({ text: '⿺瓜J包', lossy: [] })
    expect(exportIds('⿺瓜\u{E0101}包', { dialect: 'bai', level: 2 })).toEqual({ text: '⿺瓜J包', lossy: [] })
  })

  it('preserves indexed BaiModifier at level 2, drops at level 1, and throws in strict mode on loss', () => {
    expect(exportIds('⿴[1]囗人', { dialect: 'bai', level: 2 })).toEqual({ text: '⿴[1]囗人', lossy: [] })
    const l1 = exportIds('⿴[1]囗人', { dialect: 'bai', level: 1 })
    expect(l1.text).toBe('⿴囗人')
    expect(l1.lossy.length).toBe(1)

    expect(() => exportIds('⿳亠丷⿵[@ct]冂古', { dialect: 'bai', level: 2, strict: true })).toThrow(/Strict export failed/)
    // Level 0 strips zi.tools suffix variants and reports them as lossy
    const l0Var = exportIds('⿰木才J', { dialect: 'bai', level: 0 })
    expect(l0Var.text).toBe('⿰木才')
    expect(l0Var.lossy.length).toBe(1)
    expect(l0Var.lossy[0].reason).toBe('bai-variant')
    expect(() => exportIds('⿰木才J', { dialect: 'bai', level: 0, strict: true })).toThrow(/Strict export failed/)
  })
})
