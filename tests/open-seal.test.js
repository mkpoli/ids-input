import { describe, expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const readSeal = name => readFileSync(new URL(`../data/open-seal/${name}`, import.meta.url))
const readData = name => readFileSync(new URL(`../data/${name}`, import.meta.url))
const manifest = JSON.parse(readSeal('manifest.json').toString('utf8'))
const readme = readSeal('README.md').toString('utf8')
const llms = readFileSync(new URL('../demo/public/llms.txt', import.meta.url), 'utf8')

const sha256 = buf => createHash('sha256').update(buf).digest('hex')

describe('the open Small Seal release', () => {
  it('names its format, version, sources and non-GPL licences', () => {
    expect(manifest.format).toBe('ids-input/open-seal')
    expect(manifest.version).toBe(1)
    expect(manifest.sources.map(s => s.key)).toEqual(['unicode-seal', 'babelstone', 'sealie'])
    for (const source of manifest.sources) {
      expect(source.licence.spdx ?? source.licence.name).not.toContain('GPL')
    }
    expect(readme).toContain('Non-GPL')
  })

  it('reports live counts matching the bundled Small Seal tables', () => {
    expect(manifest.counts.components).toBe(11499)
    expect(manifest.counts.encoded).toBe(11328)
    expect(manifest.counts.templates).toBe(171)
    expect(manifest.counts.links).toBe(44880)
    expect(manifest.counts.descriptions).toBe(8230)
    expect(
      manifest.counts.linksByTier.source
      + manifest.counts.linksByTier.editorial
      + manifest.counts.linksByTier.derived,
    ).toBe(manifest.counts.links)
    expect(
      manifest.counts.descriptionsByTier.editorial
      + manifest.counts.descriptionsByTier.derived,
    ).toBe(manifest.counts.descriptions)
  })

  it('lists exact file sizes and SHA-256 digests without duplicating .gz files in data/open-seal', () => {
    expect(manifest.files.map(f => f.name)).toEqual([
      'seal-component-associations.json.gz',
      'seal-ids.tsv.gz',
      'README.md',
    ])
    expect(existsSync(new URL('../data/open-seal/seal-component-associations.json.gz', import.meta.url))).toBe(false)
    expect(existsSync(new URL('../data/open-seal/seal-ids.tsv.gz', import.meta.url))).toBe(false)
    for (const file of manifest.files) {
      const buf = file.name === 'README.md' ? readSeal(file.name) : readData(file.name)
      expect(buf.byteLength).toBe(file.bytes)
      expect(sha256(buf)).toBe(file.sha256)
    }
  })

  it('indexes the open-seal files in llms.txt', () => {
    expect(llms).toContain('/data/open-seal/manifest.json')
    expect(llms).toContain('/data/open-seal/seal-component-associations.json.gz')
    expect(llms).toContain('/data/open-seal/seal-ids.tsv.gz')
  })

  it('rebuilds the committed manifest and README cleanly', () => {
    const build = Bun.spawnSync([process.execPath, 'scripts/build_open_seal.mjs', '--check'], { encoding: 'utf8' })
    expect(build.exitCode).toBe(0)
  })
})
