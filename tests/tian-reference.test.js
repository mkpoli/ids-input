import { expect, test } from 'bun:test'
import { tianAlias, tianRows, tianSources } from '../demo/lib/tian.js'
import { componentForms, writtenForm } from '../src/core/forms.js'

test('the comparison rows use the two editor choices and their source witnesses', () => {
  const choices = componentForms('天')
  const [short, long] = choices.map(choice => choice.write)
  expect(writtenForm(choices, tianAlias)).toEqual(choices[0])
  expect(tianRows.map(row => row.sequence)).toEqual([
    short, long, ...['⿰', '⿱'].flatMap(op => [short, long].flatMap(a => [short, long].map(b => op + a + b))),
  ])
  expect(tianSources.map(source => source.label)).toContain('Adobe-Japan1 CID+3121')
})
