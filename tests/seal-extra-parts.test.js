import { expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import extras from '../data/seal-extra-parts.json' with { type: 'json' }

const gz = path => JSON.parse(gunzipSync(readFileSync(new URL(path, import.meta.url))))

it('lists seal compositions whose every component the engine draws in Small Seal', () => {
  const { records } = gz('../node_modules/@han-compose/composer/data/sources/small-seal/outlines.json.gz')
  const leaves = part => [...part].filter(char => !/[⿰-⿿]/u.test(char))
  expect(extras.filter(part => leaves(part).some(char => !records[char]))).toEqual([])
  const curated = new Set(gz('../data/small-seal.json.gz').parts.map(part => part.part))
  expect(extras.filter(part => curated.has(part))).toEqual([])
})
