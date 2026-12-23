// The forms a component may be written as: sequences, sibling encodings and named variants.
import { expect, it } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { componentForms, bundledIvsForm, ucvFormOf, ucvIdentifier, writtenForm } from '../src/core/forms.js'
import { createUcvIndex } from '../src/core/ucv.js'
import { parse, variantIdentifier, write } from '../src/core/ids.js'

const ucv = createUcvIndex(JSON.parse(await readFile(new URL('../data/ucv.json', import.meta.url), 'utf8')))
const DOTTED = '者\u{E0101}'

it('gives nothing for a component with one form, a node or an empty slot', () => {
  expect(componentForms('一', { ucv })).toEqual([])
  expect(componentForms(null, { ucv })).toEqual([])
  expect(componentForms(/** @type {any} */ ({ op: '⿰', parts: ['氵', '壬'] }), { ucv })).toEqual([])
})

it('lists the character, then its variation sequences', () => {
  const forms = componentForms('者', { sequences: new Map([['者', [DOTTED]]]) })
  expect(forms).toEqual([{ write: '者', kind: 'plain' }, { write: DOTTED, kind: 'sequence' }])
  expect(writtenForm(forms, DOTTED)?.kind).toBe('sequence')
  // A component already carrying a selector lists plain and itself even without an export entry.
  expect(componentForms('木\uFE00')).toEqual([{ write: '木', kind: 'plain' }, { write: '木\uFE00', kind: 'sequence' }])
})

it('offers the other characters of a unifiable entry as sibling encodings', () => {
  const forms = componentForms('壬', { ucv })
  expect(forms.map(form => form.write)).toEqual(['壬', '王', '𡈼'])
  expect(forms[1]).toEqual({ write: '王', kind: 'sibling', entry: '1', unifiable: true, form: 3, glyph: 'u738b' })
})

it('offers the other character of a non-unifiable entry, marked as such', () => {
  const forms = componentForms('閒', { ucv })
  const sibling = forms.find(form => form.write === '間')
  expect(sibling?.kind).toBe('sibling')
  expect(sibling?.unifiable).toBe(false)
  expect(sibling?.entry).toBe('325')
})

it('offers a description an entry gives for a form', () => {
  const forms = componentForms('烕', { ucv })
  expect(forms.map(form => form.write)).toContain('⿵戊天')
})

it('writes a form no code point names with its variant identifier only when asked', () => {
  expect(componentForms('壬', { ucv }).some(form => form.kind === 'variant')).toBe(false)
  const forms = componentForms('壬', { ucv, variants: true })
  expect(forms.map(form => form.write)).toEqual(['壬', '壬q0012', '王', '𡈼'])
  expect(forms[1]).toEqual({ write: '壬q0012', kind: 'variant', entry: '1', unifiable: true, form: 2, glyph: 'u58ec-t' })
})

it('names a form the way zi.tools does', () => {
  expect(ucvIdentifier('8a', 2, 2)).toBe('q008a2')
  expect(ucvIdentifier('213a', 9, 13)).toBe('q213a09')
  expect(ucvIdentifier('298za', 1, 2)).toBeNull()
  expect(variantIdentifier('q008a2')).toEqual({ kind: 'ucv', sign: 'q', entry: '8a', form: 2, other: '' })
  expect(variantIdentifier('q213a09')).toEqual({ kind: 'ucv', sign: 'q', entry: '213a', form: 9, other: '' })
})

it('reads a component with such an identifier back as that form', () => {
  const found = ucvFormOf(ucv, '壬q0012')
  expect(found?.entry.id).toBe('1')
  expect(found?.form.glyph).toBe('u58ec-t')
  expect(ucvFormOf(ucv, '壬')).toBeNull()
  expect(ucvFormOf(ucv, '壬T')).toBeNull()
  // An entry the component is no form of.
  expect(ucvFormOf(ucv, '壬q3212')).toBeNull()
  expect(writtenForm(componentForms('壬q0012', { ucv, variants: true }), '壬q0012')?.kind).toBe('variant')
})

it('keeps the identifier on the component when a description is read and written', () => {
  const read = parse('⿰氵壬q0012')
  expect(read.problem).toBeUndefined()
  expect(/** @type {any} */ (read.tree).parts).toEqual(['氵', '壬q0012'])
  expect(write(/** @type {any} */ (read.tree))).toBe('⿰氵壬q0012')
})

import { formedTree, glyphReference } from '../src/core/forms.js'
import { runPreview } from '../src/core/preview.js'

it('writes a form only an outline draws as its glyph reference, and drops other identifiers', () => {
  const shaped = formedTree(/** @type {any} */ (parse('⿰氵.壬q0012').tree), ucv)
  expect(shaped.formed).toBe(true)
  expect(write(/** @type {any} */ (shaped.tree))).toBe('⿰氵&GW-u58ec-t;')
  expect(glyphReference('u58ec-t')).toBe('&GW-u58ec-t;')
  const plain = formedTree(/** @type {any} */ (parse('⿰氵.壬T').tree), ucv)
  expect(plain.formed).toBe(false)
  expect(write(/** @type {any} */ (plain.tree))).toBe('⿰氵壬')
})

it('offers a form the source has only as an image', () => {
  expect(componentForms('氵', { ucv, variants: true }).map(form => form.write)).toEqual(['氵', '氵q4302'])
  const shaped = formedTree(/** @type {any} */ (parse('⿰氵q4302壬').tree), ucv)
  expect(shaped.formed).toBe(true)
  expect(write(/** @type {any} */ (shaped.tree))).toBe('⿰&GW-u6c3a-01;壬')
})

it('leaves an identifier of another entry as the plain component', () => {
  const plain = formedTree(/** @type {any} */ (parse('⿰氵壬q3212').tree), ucv)
  expect(plain.formed).toBe(false)
  expect(write(/** @type {any} */ (plain.tree))).toBe('⿰氵壬')
})

it('asks the preview for the formed description, and for no final image of it', async () => {
  /** @type {string[]} */
  const asked = []
  const steps = await new Promise(resolve => {
    /** @type {any[]} */
    const seen = []
    runPreview('⿰氵壬q0012', {
      preview: async (/** @type {string} */ text) => { asked.push(`preview ${text}`); return { d: 'M0 0' } },
      drawing: async (/** @type {string} */ text) => { asked.push(`drawing ${text}`); return 'final.png' },
      formed: async () => '⿰氵&GW-u58ec-t;',
      signal: new AbortController().signal,
    }, patch => { seen.push(patch); if (patch.step) resolve(seen) })
  })
  expect(asked).toEqual(['preview ⿰氵&GW-u58ec-t;'])
  expect(steps.at(-1).step).toBe('composed')
})

it('draws the plain description, final image and all, where no identifier names a form', async () => {
  /** @type {string[]} */
  const asked = []
  await new Promise(resolve => runPreview('⿰氵壬T', {
    preview: async (/** @type {string} */ text) => { asked.push(`preview ${text}`); return { d: 'M0 0' } },
    drawing: async (/** @type {string} */ text) => { asked.push(`drawing ${text}`); return null },
    formed: async () => null,
    signal: new AbortController().signal,
  }, patch => { if (patch.step) resolve(patch) }))
  expect(asked.sort()).toEqual(['drawing ⿰氵壬', 'preview ⿰氵壬'])
})

import { formedText } from '../src/core/forms.js'

it('forms one component alone, which is no description', () => {
  expect(formedText('壬q0012', ucv)).toBe('&GW-u58ec-t;')
  expect(formedText('⿰氵壬q0012', ucv)).toBe('⿰氵&GW-u58ec-t;')
  expect(formedText('壬T', ucv)).toBeNull()
  expect(formedText('壬', ucv)).toBeNull()
  expect(formedText('ab12', ucv)).toBeNull()
})

import { drawnForm } from '../src/core/forms.js'
import { drawnText, plainText } from '../src/core/preview.js'

it('names forms of the unifiable list only', () => {
  expect(ucvFormOf(ucv, '閒q3252')).toBeNull()
  expect(formedText('⿰亻閒q3252', ucv)).toBeNull()
})

it('draws an identifier that names another character as that character', () => {
  expect(drawnForm(ucv, '壬q0013')).toBe('王')
  expect(formedText('⿰氵壬q0013', ucv)).toBe('⿰氵王')
  expect(drawnForm(ucv, '壬q0012')).toBe('&GW-u58ec-t;')
  // A form that is a description cannot stand for one component of the drawing.
  expect(drawnForm(ucv, '烕q008a2')).toBeNull()
})

it('offers no variant identifier where the caller says a component cannot carry one', () => {
  expect(componentForms('壬', { ucv, variants: false }).map(form => form.write)).toEqual(['壬', '王', '𡈼'])
})

it('reads a text as a composer draws it when no form is known', async () => {
  expect(plainText('⿰氵壬q0012')).toBe('⿰氵壬')
  expect(plainText('壬q0012')).toBe('壬')
  expect(plainText('⿰氵壬')).toBe('⿰氵壬')
  expect(plainText('ab')).toBe('ab')
  expect(await drawnText('⿰氵壬q0012', async () => '⿰氵&GW-u58ec-t;')).toBe('⿰氵&GW-u58ec-t;')
  expect(await drawnText('⿰氵壬T', async () => null)).toBe('⿰氵壬')
  expect(await drawnText('⿰氵壬q0012', async () => { throw new Error('unread') })).toBe('⿰氵壬')
  expect(await drawnText('⿰氵壬q0012', undefined)).toBe('⿰氵壬')
  expect(await drawnText('⿰氵壬', async () => { throw new Error('never asked') })).toBe('⿰氵壬')
  // An entry is drawn as its description, whether or not it holds a letter to ask about.
  expect(await drawnText('{士}⿱士口', async () => { throw new Error('never asked') })).toBe('⿱士口')
  expect(plainText('{士}⿱士口')).toBe('⿱士口')
})

it('offers plain 天 and VS17 once each, even without exported variation data', () => {
  const long = '天\u{E0100}'
  const expected = [{ write: '天', kind: 'plain' }, { write: long, kind: 'sequence' }]
  const sequences = new Map([['天', [long]]])
  expect(bundledIvsForm('天\u{E0101}')).toBeUndefined()
  expect(bundledIvsForm('天q0081')).toBeUndefined()
  expect(bundledIvsForm('&GW-u5929-g;')).toBe('天')
  expect(componentForms('&GW-u5929-g;')).toEqual(expected)
  expect(writtenForm(expected, '&GW-u5929-g;')).toEqual(expected[0])
  for (const part of ['天', long, '天\u0301', long + '\u0301']) {
    expect(componentForms(part)).toEqual(expected)
    expect(componentForms(part, { sequences })).toEqual(expected)
    expect(componentForms(part, { ucv }).map(form => form.write)).toEqual(['天', long, '夭'])
  }
})

import { identifiedForms } from '../src/core/forms.js'
import { occurrenceChoices } from '../src/core/ucv-choice.js'

it('offers an entry form only an outline draws by the identifier that draws it', () => {
  const listed = occurrenceChoices(ucv, '壬', []).flatMap(entry => entry.forms.map(form => ({ write: form.write, glyph: form.glyph, entry: entry.id, unifiable: true, kind: /** @type {const} */ ('sibling') })))
  expect(listed.map(form => form.write)).toContain('&GW-u58ec-t;')
  const forms = identifiedForms(listed, componentForms('壬', { ucv, variants: true }))
  expect(forms.map(form => form.write)).toEqual(['壬q0012', '王', '𡈼'])
  expect(formedText('⿰氵' + forms[0].write, ucv)).toBe('⿰氵&GW-u58ec-t;')
  // Where no identifier may be written, the glyph reference stays.
  expect(identifiedForms(listed, componentForms('壬', { ucv }))).toEqual(listed)
})
