import { describe, expect, it } from 'bun:test'
import { decomposable, lookupChar, tokens } from '../src/core/decompose.js'
import { unalias } from '../src/core/aliases.js'
import { normalizeMarks, splitMarks, unfinishedCustom, entryNotes, readingOf, variantIdentifier, variantOf, withoutVariants, customKind, customsOf, EMPTY, LONGEST, OPERATORS, OPERATOR_GROUPS, applyOperator, arity, clear, descriptionEnd, entryBody, entryDescription, isComponent, isDescription, isLetter, isSequence, leaves, nextEmpty,
  parse, partAt, paths, place, problemOf, replaceAt, samePath, swapOp, unwrap, wrap, write, writeDraft } from '../src/core/index.js'

const tree = text => parse(text, { open: true }).tree

describe('a whole description', () => {
  it('reads as a tree of operators and components', () => {
    expect(parse('⿰亻⿱七木').tree).toEqual({ op: '⿰', parts: ['亻', { op: '⿱', parts: ['七', '木'] }] })
    expect(parse('⿲彳⿱山王攵').tree.parts).toHaveLength(3)
    expect(parse('⿾疋').tree).toEqual({ op: '⿾', parts: ['疋'] })
  })
  it('names what is wrong', () => {
    expect(parse('⿰亻').problem).toBe('missing')
    expect(parse('⿰亻木林').problem).toBe('extra')
    expect(parse('⿰亻\u0378').problem).toBe('component')
    expect(parse('木').problem).toBe('character')
    expect(parse('').problem).toBe('character')
    expect(parse('⿰亻\t木').problem).toBe('character')
    expect(parse('⿰亻 木').problem).toBe('extra')
    expect(parse('⿰' + '口'.repeat(LONGEST)).problem).toBe('character')
    expect(problemOf('⿰亻木')).toBeNull()
    expect(problemOf('⿰亻')).toBe('missing')
  })
  it('reads a zi.tools entry as its description, without the notes around it', () => {
    expect(parse('⿻乚一(.,T)').tree).toEqual({ op: '⿻', parts: ['乚', '一'] })
    expect(write(parse('{士}⿱十一').tree)).toBe('⿱十一')
    expect(write(parse('{?0丗}⿻⿺𠃊〢一(P)').tree)).toBe('⿻⿺𠃊〢一')
    expect(write(parse('{丗}⿱卅一(T)').tree)).toBe('⿱卅一')
    expect(parse('{士}⿱十一', { open: true }).tree).toEqual({ op: '⿱', parts: ['十', '一'] })
    expect(isSequence('{士}⿱十一')).toBe(true)
    expect(isDescription('⿻乚一(.,T)')).toBe(true)
    expect(entryDescription('{一}一')).toBe('一')
    expect(entryBody('{一}一')).toEqual({ text: '一', start: 3 })
    // Notes that do not name variants, or name no character, stay in the text.
    expect(parse('⿱十一(士)').problem).toBe('extra')
    expect(parse('{士,士}⿱十一').problem).toBe('character')
    expect(parse('{22}⿱十一').problem).toBe('character')
    expect(parse('{、}⿱十一').problem).toBe('character')
    expect(parse('{😀}⿱十一').problem).toBe('character')
    expect(parse('(.)').problem).toBe('character')
    expect(parse('{士}', { open: true }).problem).toBe('extra')
    // A definition follows a complete description; (d) can also be a description's own components.
    expect(parse('⿲(d)').tree).toEqual({ op: '⿲', parts: ['(', 'd', ')'] })
    expect(parse('#(H)').problem).toBe('character')
    expect(write(parse('{㇈}⿱十一').tree)).toBe('⿱十一')
    // A parenthesis is a component as it was before, not a definition.
    expect(write(parse('⿰木(').tree)).toBe('⿰木(')
  })
  it('keeps a zi.tools modifier with its operator', () => {
    expect(parse('⿴[1]囗人').tree).toEqual({ op: '⿴', parts: ['囗', '人'], note: '1' })
    expect(write(parse('⿻[1:]丨日').tree)).toBe('⿻[1:]丨日')
    expect(write(parse('⿻[.,x]〢日').tree)).toBe('⿻[.,x]〢日')
    expect(write(parse('㇯[2]王一').tree)).toBe('㇯[2]王一')
    expect(descriptionEnd([...'⿻[1:]丨日木'])).toBe(7)
    // Brackets outside the modifier grammar still stand as components.
    expect(write(parse('⿰[木').tree)).toBe('⿰[木')
    expect(parse('⿰[]木').problem).toBe('extra')
    // Editing below the operator keeps the modifier with it.
    expect(write(place(parse('⿴[1]囗水').tree, [1], { op: '⿰', parts: ['水', '一'] }).tree)).toBe('⿴[1]囗⿰水一')
    // A different operator starts without one.
    expect(write(swapOp(parse('⿴[1]囗人').tree, [], '⿵').tree)).toBe('⿵囗人')
    // Only operators zi.tools gives modifiers to read one; elsewhere the brackets stay components.
    expect(parse('⿲[1]').tree).toEqual({ op: '⿲', parts: ['[', '1', ']'] })
    expect(parse('⿸[1]厂人').problem).toBe('extra')
    // A note that is not a modifier is not written back.
    expect(write({ op: '⿴', note: 'x]y', parts: ['囗', '人'] })).toBe('⿴囗人')
  })
  it('reads a stroke chain that names a character as that character', () => {
    expect(parse('⿰#(H)木', { open: true }).tree).toEqual({ op: '⿰', parts: ['一', '木'] })
    expect(write(parse('⿰#(H)木').tree)).toBe('⿰一木')
    expect(write(parse('⿰#(Wg)木').tree)).toBe('⿰㇁木')
    expect(write(parse('⿰#(-丨𠃍-一z)木').tree)).toBe('⿰口木')
    expect(parse('#(H)', { open: true }).tree).toBe('一')
    expect(write(parse('⿰#(Qa)木').tree)).toBe('⿰◝木')
    expect(write(parse('⿰#(SZ)木').tree)).toBe('⿰㇘木')
    // A variation selector after the chain stays with the character.
    expect(parse('⿰#(H)\u{E0100}木').tree.parts[0]).toBe('一\u{E0100}')
    expect(descriptionEnd([...'⿰#(H)木'])).toBe(6)
    // A variation selector and a tone mark after a stroke chain belong to it.
    expect(descriptionEnd([...'#(H)\uFE00'])).toBe(5)
    expect(descriptionEnd([...'#(H)\uFE00\u302E木'])).toBe(6)
    // A chain that names no character is a component of its own.
    expect(parse('⿰#(ZZZ)木').tree).toEqual({ op: '⿰', parts: ['#(ZZZ)', '木'] })
    expect(write(parse('⿰#木').tree)).toBe('⿰#木')


  })
  it('keeps a variation selector with its component', () => {
    expect(parse('⿱艹曷\u{E0100}').tree.parts[1]).toBe('曷\u{E0100}')
    expect(leaves(parse('⿱艹曷\u{E0100}').tree).map(leaf => leaf.char)).toEqual(['艹', '曷\u{E0100}'])
  })
  it('takes ？, katakana letters, strokes and radicals as components', () => {
    expect(isDescription('⿰？木')).toBe(true)
    expect(isDescription('⿱コ疋')).toBe(true)
    expect(isDescription('⿱㇒一')).toBe(true)
    expect(isDescription('⿰⺡骨')).toBe(true)
    expect(isComponent('\u0378')).toBe(false)
    expect(isComponent(null)).toBe(false)
  })
  it('takes letters and digits independently of preview font coverage', () => {
    expect(parse('⿸广⿰KO').tree).toEqual({ op: '⿸', parts: ['广', { op: '⿰', parts: ['K', 'O'] }] })
    for (const char of ['a', 'Z', '0', 'é', 'Ω', 'Ж', 'ӂ', 'ꙮ', 'ά', 'א', 'ش', 'अ', '𐐀', 'あ', 'ア', 'ー', 'ㇰ', '가', 'ㄱ', 'ᄀ', 'Ｋ', '０', 'ｶ', '\u{1B001}']) {
      expect(isLetter(char)).toBe(true)
      expect(isComponent(char)).toBe(true)
    }
    // Spaces and invisible Hangul fillers stay out.
    for (const char of [' ', '\u3164', '\u115F', '\uFFA0']) expect(isComponent(char)).toBe(false)
    expect(isLetter('木')).toBe(false)
  })
  it('round-trips ideographs, symbols and private-use components', () => {
    for (const char of ['〇', '〆', '〡', '𛅰', '𘬀', '!', '.', '-', '∞', '☯', '😀', '\u0301', '\uE000', '\u{F0000}', '\u{100000}']) {
      const text = `⿰${char}木`
      expect(isComponent(char)).toBe(true)
      expect(write(parse(text).tree)).toBe(text)
      expect(descriptionEnd([...text])).toBe([...text].length)
    }
    expect(isLetter('〇')).toBe(false)
    expect(parse('〇', { open: true }).tree).toBe('〇')
    expect(write(parse('⿰〇\u{E0100}木').tree)).toBe('⿰〇\u{E0100}木')
  })
  it('reserves operators, slots and invisible or invalid code points', () => {
    for (const char of [...OPERATORS.map(([op]) => op), EMPTY, '＋', '\u0000', '\u200D', '\uFE0F', '\u{E0100}', '\uD800', '\uFFFF', '\u{10FFFF}', '\u0378']) {
      expect(isComponent(char)).toBe(false)
    }
  })
  it('knows each operator\'s arity', () => {
    expect(OPERATORS).toHaveLength(18)
    expect(arity('⿲')).toBe(3)
    expect(arity('〾')).toBe(1)
    expect(arity('木')).toBe(0)
    expect(isSequence('⿰')).toBe(true)
    expect(isSequence('木')).toBe(false)
  })
  it('finds where a description ends inside longer text', () => {
    expect(descriptionEnd([...'⿰亻哥と'])).toBe(3)
    expect(descriptionEnd([...'⿰亻'])).toBe(-1)
    expect(descriptionEnd([...'\u0378'])).toBe(-1)
    expect(descriptionEnd([...'⿰KO and'])).toBe(3)
  })
})

describe('a draft read as the editor reads it', () => {
  it('reads ⬚ and the parts still missing at the end as empty slots', () => {
    expect(tree('⿰亻')).toEqual({ op: '⿰', parts: ['亻', null] })
    expect(tree('⿰⬚木')).toEqual({ op: '⿰', parts: [null, '木'] })
    expect(tree('')).toBeNull()
    expect(tree('木')).toBe('木')
  })
  it('still names what is wrong', () => {
    expect(parse('⿰亻木林', { open: true }).problem).toBe('extra')
    expect(parse('⿰亻\u0378', { open: true }).problem).toBe('component')
  })
  it('keeps ？, the part no character names, apart from an empty slot', () => {
    expect(tree('⿰？木')).toEqual({ op: '⿰', parts: ['？', '木'] })
  })
  it('reads a pasted ＋ as an empty slot too, and writes ⬚', () => {
    expect(tree('⿰＋木')).toEqual({ op: '⿰', parts: [null, '木'] })
    expect(write(tree('⿰＋木'))).toBe('⿰⬚木')
    expect(parse('⿰＋木').problem).toBe('component')
  })
  it('writes an empty slot as ⬚, which no whole description takes', () => {
    for (const text of ['⿰⿱匕失⿱コ疋', '⿲亻⬚木', '⿲亻？木', '⿾疋', '⿻⬚⬚']) expect(write(tree(text))).toBe(text)
    expect(write(null)).toBe(EMPTY)
    expect(parse('⿰⬚木').problem).toBe('component')
  })
  it('leaves the operands a draft still misses at its end out of the field text', () => {
    expect(writeDraft(tree('⿰亻'))).toBe('⿰亻')
    expect(writeDraft(tree('⿳木'))).toBe('⿳木')
    expect(writeDraft(tree('⿳⬚木'))).toBe('⿳⬚木')
    // A variant identifier at the end of a shortened text would read as the next part.
    expect(writeDraft({ op: '⿰', parts: ['𢎘z', null] })).toBe('⿰𢎘z⬚')
    expect(writeDraft({ op: '⿰', parts: [{ op: '⿱', parts: ['一', '𢎘z'] }, null] })).toBe('⿰⿱一𢎘z⬚')
    expect(writeDraft({ op: '⿰', parts: ['𢎘z', '十'] })).toBe('⿰𢎘z十')
    expect(writeDraft(tree('⿲木⬚⬚'))).toBe('⿲木')
    expect(writeDraft(tree('⿳⿳艹土⿱我弓⬚⬚'))).toBe('⿳⿳艹土⿱我弓')
    // A slot with a part after it stays written, or that part would move into the operator before it.
    const inner = { op: '⿰', parts: [{ op: '⿱', parts: ['木', null] }, '日'] }
    expect(writeDraft(inner)).toBe('⿰⿱木⬚日')
    // A mark follows the last operand, so a marked node keeps its slots written.
    for (const text of ['⿰木⬚ˊ', '⿳木⬚⬚ˊ', '⿰⬚木ˊ']) expect(writeDraft(tree(text))).toBe(text)
    for (const text of ['⿰亻', '⿳木', '⿳⬚木', '⿳⿳艹土⿱我弓', '⿰⿱木⬚日']) expect(tree(writeDraft(tree(text)))).toEqual(tree(text))
  })
})

describe('the editor verbs', () => {
  const t = tree('⿰亻⿱七木')
  it('split a slot: the part first, then empty slots', () => {
    expect(write(wrap('⿲', '木'))).toBe('⿲木⬚⬚')
    expect(wrap('⿾', '疋')).toEqual({ op: '⿾', parts: ['疋'] })
  })
  it('swap an operator and keep its parts', () => {
    expect(write(swapOp(t, [1], '⿻').tree)).toBe('⿰亻⿻七木')
    expect(write(swapOp(t, [], '⿲').tree)).toBe('⿲亻⿱七木⬚')
    expect(write(swapOp(tree('⿲亻木⬚'), [], '⿰').tree)).toBe('⿰亻木')
  })
  it('flatten a nested same-axis binary chain when swapping to a ternary operator', () => {
    expect(write(swapOp(tree('⿱⿱木人口'), [], '⿳').tree)).toBe('⿳木人口')
    expect(write(swapOp(tree('⿱木⿱人口'), [], '⿳').tree)).toBe('⿳木人口')
    expect(write(swapOp(tree('⿰⿰亻木口'), [], '⿲').tree)).toBe('⿲亻木口')
    expect(write(swapOp(tree('⿰亻⿰木口'), [], '⿲').tree)).toBe('⿲亻木口')
    expect(write(swapOp(tree('⿱⿱木人口'), [], '⿲').tree)).toBe('⿲木人口')
    expect(write(swapOp(tree('⿰亻⿱⿱木人口'), [1], '⿳').tree)).toBe('⿰亻⿳木人口')
    expect(write(swapOp(tree('⿱⿱木人⬚'), [], '⿳').tree)).toBe('⿳木人⬚')
    expect(write(swapOp(tree('⿱⿱木人⿱口日'), [], '⿳').tree)).toBe('⿳⿱木人⿱口日⬚')
    expect(applyOperator(tree('⿱⿱木人口'), [], '⿳')).toEqual({
      tree: tree('⿳木人口'),
      chosen: [],
    })
  })
  it('refuse a swap that would drop a filled part', () => {
    expect(swapOp(tree('⿲亻木口'), [], '⿰')).toEqual({ problem: 'drop' })
    expect(swapOp(t, [1], '⿾')).toEqual({ problem: 'drop' })
  })
  it('drop parts on request, keeping the filled ones first', () => {
    expect(write(swapOp(tree('⿲亻木口'), [], '⿰', { drop: true }).tree)).toBe('⿰亻木')
    expect(write(swapOp(tree('⿲亻⬚口'), [], '⿰', { drop: true }).tree)).toBe('⿰亻口')
    expect(write(swapOp(t, [1], '⿾', { drop: true }).tree)).toBe('⿰亻⿾七')
    expect(write(applyOperator(tree('⿲亻木口'), [], '⿰', { drop: true }).tree)).toBe('⿰亻木')
  })
  it('remove one level, keeping the first part that is filled', () => {
    expect(write(unwrap(t, [1]))).toBe('⿰亻七')
    expect(write(unwrap(tree('⿰⬚木'), []))).toBe('木')
    expect(unwrap(tree('⿰⬚⬚'), [])).toBeNull()
    expect(unwrap(t, [0])).toBe(t)
  })
  it('clear a slot', () => {
    expect(write(clear(t, [1, 0]))).toBe('⿰亻⿱⬚木')
    expect(clear(t, [])).toBeNull()
  })
  it('replace a part, leaving the tree it came from as it was', () => {
    const next = replaceAt(t, [1, 1], '朩')
    expect(write(next)).toBe('⿰亻⿱七朩')
    expect(write(t)).toBe('⿰亻⿱七木')
  })
})

describe('an operator put on a draft', () => {
  it('on an empty tree, chooses its first slot', () => {
    expect(applyOperator(null, [], '⿰')).toEqual({ tree: { op: '⿰', parts: [null, null] }, chosen: [0] })
  })
  it('on a component, splits it and chooses the new slot beside it', () => {
    const { tree: next, chosen } = applyOperator(tree('⿰亻失'), [1], '⿱')
    expect(write(next)).toBe('⿰亻⿱失⬚')
    expect(chosen).toEqual([1, 1])
  })
  it('a unary one on a component chooses the component', () => {
    expect(applyOperator(tree('⿰亻疋'), [1], '⿾').chosen).toEqual([1])
  })
  it('a unary one on an empty slot chooses the slot inside it', () => {
    const { tree: next, chosen } = applyOperator(tree('⿰亻⬚'), [1], '⿾')
    expect(write(next)).toBe('⿰亻⿾⬚')
    expect(chosen).toEqual([1, 0])
  })
  it('on a node, swaps it, or refuses to drop a filled part', () => {
    expect(write(applyOperator(tree('⿰亻木'), [], '⿱').tree)).toBe('⿱亻木')
    expect(applyOperator(tree('⿲亻木口'), [], '⿰')).toEqual({ problem: 'drop' })
  })
  it('with nothing to fill, takes the whole tree as its first part', () => {
    const { tree: next, chosen } = applyOperator(tree('⿰亻木'), null, '⿱')
    expect(write(next)).toBe('⿱⿰亻木⬚')
    expect(chosen).toEqual([1])
  })
  it('puts the whole tree inside a new empty enclosure', () => {
    for (const op of ['⿴', '⿵', '⿶', '⿷', '⿸', '⿹', '⿺', '⿼', '⿽']) {
      const { tree: next, chosen } = applyOperator(tree('⿰亻⬚'), null, op)
      expect(write(next)).toBe(`${op}⬚⿰亻⬚`)
      expect(chosen).toEqual([0])
    }
  })
})

describe('a part placed', () => {
  it('moves on to the next empty slot, or stays', () => {
    expect(place(tree('⿰⬚⬚'), [0], '亻')).toEqual({ tree: { op: '⿰', parts: ['亻', null] }, chosen: [1] })
    expect(place(tree('⿰亻⬚'), [1], '木').chosen).toEqual([1])
  })
})

describe('moving through a tree', () => {
  const t = tree('⿰⬚⿱七⬚')
  it('steps through every part in reading order', () => {
    expect(paths(t)).toEqual([[], [0], [1], [1, 0], [1, 1]])
    expect(leaves(t).map(leaf => leaf.char)).toEqual([null, '七', null])
    expect(partAt(t, [1, 1])).toBeNull()
    expect(partAt(t, [0, 0])).toBeUndefined()
  })
  it('finds the next empty slot, coming round', () => {
    expect(nextEmpty(t)).toEqual([0])
    expect(nextEmpty(t, [0])).toEqual([1, 1])
    expect(nextEmpty(t, [1, 1])).toEqual([0])
    expect(nextEmpty(tree('⿰亻木'))).toBeNull()
  })
  it('compares paths', () => {
    expect(samePath([1, 0], [1, 0])).toBe(true)
    expect(samePath([], [])).toBe(true)
    expect(samePath([1], [1, 0])).toBe(false)
    expect(samePath(null, [])).toBe(false)
  })
})

describe('the operator groups', () => {
  it('hold every operator once, each in the group of its arity', () => {
    const all = OPERATOR_GROUPS.flatMap(group => group.ops)
    expect(all.slice().sort()).toEqual(OPERATORS.map(([op]) => op).sort())
    for (const group of OPERATOR_GROUPS) for (const op of group.ops) expect(arity(op)).toBe(group.arity)
  })
})


it('treats emoji sequences as single components', () => {
  for (const emoji of ['👩🏽‍💻', '👍🏽', '🇯🇵', '1️⃣']) {
    const sequence = `⿰${emoji}木`
    const result = parse(sequence)
    expect(result.problem).toBeUndefined()
    expect(result.tree.parts).toEqual([emoji, '木'])
    expect(write(result.tree)).toBe(sequence)
    expect(descriptionEnd([...sequence])).toBe([...sequence].length)
  }
})

describe('components no code point names', () => {
  it('reads each as one part, in its source spelling', () => {
    expect(parse('⿹{53}一').tree).toEqual({ op: '⿹', parts: ['{53}', '一'] })
    expect(parse('⿱&CDP-8BD0;心').tree).toEqual({ op: '⿱', parts: ['&CDP-8BD0;', '心'] })
    expect(parse('⿱丿⿹#(-𠃌㇉)一').tree).toEqual({ op: '⿱', parts: ['丿', { op: '⿹', parts: ['#(-𠃌㇉)', '一'] }] })
    for (const text of ['⿹{53}一', '⿱&CDP-8BD0;心', '⿱丿⿹#(-𠃌㇉)一', '⿰&U-i001+4E00;&GT-K01666;']) expect(write(parse(text).tree)).toBe(text)
  })
  it('names the notation', () => {
    expect(customKind('{53}')).toBe('numbered')
    expect(customKind('&CDP-8BD0;')).toBe('entity')
    expect(customKind('#(-𠃌㇉)')).toBe('chain')
    expect(customKind('一')).toBeNull()
    expect(customKind('{53}一')).toBeNull()
    expect(customsOf(parse('⿰{5}⿱&A-1;木').tree)).toEqual(['{5}', '&A-1;'])
  })
  it('leaves unfinished or malformed ones to the ordinary reading', () => {
    expect(parse('⿰{木').tree).toEqual({ op: '⿰', parts: ['{', '木'] })
    expect(parse('⿰{5木').problem).toBe('extra')
    // A draft reads as the whole description does.
    for (const text of ['⿲{1}', '⿳{1}', '⿰⿰{1}']) expect(parse(text, { open: true }).tree).toEqual(parse(text).tree)
    expect(parse('⿰{5}', { open: true }).tree).toEqual({ op: '⿰', parts: ['{5}', null] })
    expect(lookupChar('&CDP-8BD0;')).toBe('&CDP-8BD0;')
    expect(lookupChar('木\u{E0100}')).toBe('木')
    expect(parse('⿰木#(HSN)').tree).toEqual({ op: '⿰', parts: ['木', '#(HSN)'] })
    expect(parse('⿲{木}').tree).toEqual({ op: '⿲', parts: ['{', '木', '}'] })
    expect(descriptionEnd([...'⿰{5}木と'])).toBe(5)
  })
})

describe('notes that are no part of a description', () => {
  it('reads a zi.tools variant identifier with the component it follows', () => {
    expect(parse('⿱一.亅').tree).toEqual({ op: '⿱', parts: ['一.', '亅'] })
    expect(parse('⿰令dhs刂(J)').tree).toEqual({ op: '⿰', parts: ['令dhs', '刂'] })
    expect(parse('⿰⿸厂.兆t斗(.)').tree).toEqual({ op: '⿰', parts: [{ op: '⿸', parts: ['厂.', '兆t'] }, '斗'] })
    expect(parse('⿱丿⿹#(-𠃌㇉)一.(.)').tree).toEqual({ op: '⿱', parts: ['丿', { op: '⿹', parts: ['#(-𠃌㇉)', '一.'] }] })
    expect(parse('⿻[1:]丨.日.').tree).toEqual({ op: '⿻', note: '1:', parts: ['丨.', '日.'] })
    for (const text of ['⿱一.亅', '⿰令dhs刂', '⿰丰..p阝']) expect(write(parse(text).tree)).toBe(text)
    expect(tokens('⿰令H刂')).toEqual(['⿰', '令H', '刂'])
  })
  it('keeps the ordinary reading where it holds', () => {
    // A Latin letter is a component of its own wherever the description reads that way.
    expect(parse('⿲令H刂').tree).toEqual({ op: '⿲', parts: ['令', 'H', '刂'] })
    expect(parse('⿰木A').tree).toEqual({ op: '⿰', parts: ['木', 'A'] })
    expect(parse('木A', { open: true }).problem).toBe('extra')
    expect(readingOf('⿰木A')).toBe('custom')
    expect(readingOf('⿱一.亅')).toBe('variant')
    expect(readingOf('⿳{1}')).toBe('literal')
  })
  it('separates a component from its identifier and says what the identifier is', () => {
    expect(variantOf('令H')).toEqual({ base: '令', variant: 'H' })
    expect(variantOf('{53}t')).toEqual({ base: '{53}', variant: 't' })
    expect(variantOf('A')).toEqual({ base: 'A', variant: '' })
    expect(variantOf('木')).toEqual({ base: '木', variant: '' })
    expect(write(withoutVariants(parse('⿰令dhs刂').tree))).toBe('⿰令刂')
    expect(variantIdentifier('.')).toEqual({ kind: 'default' })
    expect(variantIdentifier('T')).toEqual({ kind: 'source', source: 'T' })
    expect(variantIdentifier('q008a2')).toEqual({ kind: 'ucv', sign: 'q', entry: '8a', form: 2, other: '' })
    expect(variantIdentifier('q3932')).toEqual({ kind: 'ucv', sign: 'q', entry: '393', form: 2, other: '' })
    expect(variantIdentifier('q454a17')).toEqual({ kind: 'ucv', sign: 'q', entry: '454a', form: 17, other: '' })
    expect(variantIdentifier('qq053194')).toEqual({ kind: 'analogy', entries: ['53', '194'] })
    expect(variantIdentifier('dhs')).toEqual({ kind: 'style' })
    expect(variantIdentifier('(')).toBeNull()
  })
  it('reads a BabelStone entry as its description, and names its sources', () => {
    expect(parse('^⿰氵骨$(GHTJKPV)').tree).toEqual({ op: '⿰', parts: ['氵', '骨'] })
    expect(parse('^⿹{53}一$(G)').tree).toEqual({ op: '⿹', parts: ['{53}', '一'] })
    expect(entryBody('^⿰氵骨$(GHTJKPV)')).toEqual({ text: '⿰氵骨', start: 1 })
    expect(entryNotes('^⿻一𡳾$(GHTV[B])')).toEqual({ sources: ['G', 'H', 'T', 'V'], virtual: ['B'] })
    expect(entryNotes('^⿰丨丨$(UCS2003)')).toEqual({ sources: ['UCS2003'] })
    expect(entryNotes('{?0丗}⿻⿺𠃊〢一(P)')).toEqual({ separator: '?0丗', variants: ['P'] })
    expect(entryNotes('⿻乚一(.,T)')).toEqual({ variants: ['.', 'T'] })
    expect(entryNotes('⿰木木')).toEqual({})
    expect(entryBody('#(H)(.)').text).toBe('#(H)')
    expect(entryBody('{一}#(T)(t)')).toEqual({ text: '#(T)', start: 3 })
    expect(parse('#(丨b一-丨)(y)', { open: true }).tree).toBe('#(丨b一-丨)')
  })
})

describe('a custom component as it is typed and looked up', () => {
  it('says where one still being written starts', () => {
    expect(unfinishedCustom('⿰木&CD')).toBe(2)
    expect(unfinishedCustom('⿰木{5')).toBe(2)
    expect(unfinishedCustom('#(一-')).toBe(0)
    expect(unfinishedCustom('&')).toBe(0)
    expect(unfinishedCustom('⿰木&CDP-8964;')).toBe(-1)
    expect(unfinishedCustom('⿰木#')).toBe(-1)
    expect(unfinishedCustom('⿰木木')).toBe(-1)
  })
  it('keeps operator names out of it', () => {
    expect(unalias('&UU+5368;')).toBe('&UU+5368;')
    expect(unalias('LR木&RU')).toBe('⿰木&RU')
    expect(unalias('#(SU)')).toBe('#(SU)')
    expect(unalias('LR#(SH')).toBe('⿰#(SH')
    expect(unalias('UD{5}LR')).toBe('⿱{5}⿰')
  })
  it('is one token alone, and can be taken apart', () => {
    expect(tokens('&CDP-8964;')).toEqual(['&CDP-8964;'])
    expect(tokens('{53}木')).toEqual(['{53}', '木'])
    expect(tokens('#(-𠃌㇉)')).toEqual(['#(-𠃌㇉)'])
    expect(decomposable('&CDP-8964;')).toBe(true)
    expect(decomposable('{53}')).toBe(true)
    expect(decomposable('？')).toBe(false)
  })
})

describe('a part written by its code', () => {
  it('is one component, by working-set serial number or by code point', () => {
    expect(parse('⿰(WS2024-01194)⿱(2FB4A)(2FBAD)').tree).toEqual({ op: '⿰', parts: ['(WS2024-01194)', { op: '⿱', parts: ['(2FB4A)', '(2FBAD)'] }] })
    expect(parse('⿰木(6728)').tree).toEqual({ op: '⿰', parts: ['木', '(6728)'] })
    expect(write(parse('⿰木(2FB4A)').tree)).toBe('⿰木(2FB4A)')
    expect(tokens('(2FB4A)木')).toEqual(['(2FB4A)', '木'])
    expect(unalias('LR木(WS2024-01194)')).toBe('⿰木(WS2024-01194)')
  })
  it('leaves other brackets as they were', () => {
    // A glyph-variant definition after a whole description is still that entry's note.
    expect(parse('⿰木土(T)').tree).toEqual({ op: '⿰', parts: ['木', '土'] })
    expect(parse('⿰(木').tree).toEqual({ op: '⿰', parts: ['(', '木'] })
    expect(parse('⿰木(110000)').problem).toBe('extra')
    expect(parse('⿰木(ws2024-01194)').problem).toBe('extra')
  })
  it('is known while it is still being written', () => {
    expect(unfinishedCustom('⿰木(2FB')).toBe(2)
    expect(unfinishedCustom('⿰木(WS2024-01')).toBe(2)
    expect(unfinishedCustom('⿰木(2FB4A)')).toBe(-1)
    expect(unfinishedCustom('#(一-')).toBe(0)
  })
})

describe('loose marks beside a custom component', () => {
  it('leave it whole, with a variant identifier too', () => {
    for (const text of ['⿹{53}一', '⿰木&CDP-8964;', '⿱丿⿹#(-𠃌㇉)一', '⿰令dhs刂']) {
      const { tree } = parse(text)
      expect(normalizeMarks(tree)).toEqual(tree)
      expect(write(normalizeMarks(tree))).toBe(text)
    }
    expect(splitMarks('{53}')).toEqual({ base: '{53}', marks: '' })
    expect(splitMarks('木ˊ')).toEqual({ base: '木', marks: 'ˊ' })
    expect(parse('⿰亻{53}ˊ').tree).toEqual({ op: '⿰', parts: ['亻', '{53}'], marks: 'ˊ' })
  })
})
