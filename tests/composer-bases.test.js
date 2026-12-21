import { expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { COMPOSER_BASES } from '../demo/lib/composer.js'
import { base as serifSheet } from '../demo/lib/baishi-serif.js'

const bytes = path => readFileSync(new URL(`../${path}`, import.meta.url))
const baseOf = path => JSON.parse(path.endsWith('.gz') ? gunzipSync(bytes(path)) : bytes(path)).base
const faces = Object.keys(COMPOSER_BASES).filter(face => face !== 'sans')

const exportPath = url => new URL(url).pathname

// Each file names the command that rebuilds it, so a stale one says what to run.
it('has every prepared file built from the export the demo uses', () => {
  const { sans, serif } = COMPOSER_BASES
  const stale = [
    ['bun run build:example-drawings', baseOf('demo/lib/example-drawings.json'), sans],
    ...faces.map(face => ['bun run build:example-drawings', baseOf(`demo/lib/example-art-${face}.json`), COMPOSER_BASES[face]]),
    ['bun run build:baishi-cheatsheet', baseOf('demo/lib/baishi-cheatsheet-outlines.json'), sans],
    ['bun run build:baishi-serif', serifSheet, serif],
    ['bun scripts/audit_palette_outlines.mjs', baseOf('data/palette-remote-glyphs.json'), sans],
    ['bun scripts/build_han_parts.mjs', baseOf('data/han-parts.json.gz'), sans],
  ].filter(([, built, used]) => exportPath(built) !== exportPath(used)).map(([command]) => command)
  expect([...new Set(stale)]).toEqual([])
})
