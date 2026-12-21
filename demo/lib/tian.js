// The comparison follows the composer's family, including its versioned witnesses.
import { tianFamily } from '@han-compose/composer/variants'
import { variationSelector } from '../../src/core/variation.js'

const plain = tianFamily.forms.find(form => form.kind === 'character')
const selected = tianFamily.forms.find(form => form.kind === 'ivs')
if (!plain || !selected) throw new Error('Incomplete 天 family')
const short = plain.text, long = selected.text
const vs = variationSelector(long)
export const tianLabel = `${short} · ${vs?.tag}`
export const tianAlias = plain.aliases?.[0] ?? ''
export const tianRows = [
  { key: 'short', sequence: short, note: 'U+5929 · ① < ②' },
  { key: 'long', sequence: long, note: `${vs?.tag} · ${vs?.codePoint} · ① > ②` },
  ...['⿰', '⿱'].flatMap(op => [
    { key: op + 'both-short', sequence: op + short + short, note: 'U+5929 / U+5929' },
    { key: op + 'short', sequence: op + short + long, note: `U+5929 / ${vs?.tag}` },
    { key: op + 'long', sequence: op + long + short, note: `${vs?.tag} / U+5929` },
    { key: op + 'both-long', sequence: op + long + long, note: `${vs?.tag} / ${vs?.tag}` },
  ]),
]
export const tianSources = [plain, selected].flatMap(form => form.sources.map(source => ({
  url: source.url,
  label: 'identifier' in source ? `${source.collection} ${source.identifier}` : new URL(source.url).searchParams.get('name'),
  title: `${source.author} · ${'edition' in source ? source.edition : source.retrieved}`,
})))

export function matchesTian(query) {
  const text = query.trim()
  return text === tianAlias || tianRows.some(row => row.sequence === text)
}
