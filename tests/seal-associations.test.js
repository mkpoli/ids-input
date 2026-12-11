import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { babelStoneAdapter, createSealAssociations, sealAssociationNames, SEAL_ASSOCIATIONS_FORMAT } from '../src/adapter/index.js'

const sealIdsText = gunzipSync(readFileSync(new URL('../data/seal-ids.tsv.gz', import.meta.url))).toString('utf8')

const doc = JSON.parse(
  gunzipSync(readFileSync(new URL('../data/seal-component-associations.json.gz', import.meta.url))).toString('utf8'),
)
const index = createSealAssociations(doc)

describe('seal-component-associations', () => {
  it('uses format 1 with seal-keyed components and non-GPL sources', () => {
    expect(doc.format).toBe(SEAL_ASSOCIATIONS_FORMAT)
    expect(index.stats().sealCharacters).toBe(11328)
    expect(index.stats().sealTemplates).toBeGreaterThan(100)
    expect(doc.license).not.toMatch(/GPL/i)
    for (const [id, comp] of Object.entries(doc.components)) {
      expect(comp.id).toBe(id)
      expect(comp.script).toBe('seal')
      expect(id.startsWith('u:3') || id.startsWith('seal:')).toBe(true)
    }
  })

  it('bridges Shuowen kSEAL_MCJK head forms to modern Han components with provenance', () => {
    // 口 bridges to u:3D374 (𽍴) via 𠙵
    const mouth = index.forHan('口')
    expect(mouth.some(m => m.seal === 'u:3D374' && m.tier === 'editorial' && m.via === '𠙵')).toBe(true)
    expect(mouth.some(m => m.kind === 'template' && m.radical === 'u:3D374')).toBe(true)

    // Reverse lookup accepts both Unicode seal character and u:3Dxxx ID
    const byChar = index.forSeal('𽍴')
    const byId = index.forSeal('u:3D374')
    expect(byChar).toEqual(byId)
    expect(byChar?.han.find(h => h.han === '𠙵')?.tier).toBe('source')
    expect(byChar?.han.find(h => h.han === '口')?.tier).toBe('editorial')

    // 阜 bridges to u:3FB00 (𿬀) via 𨸏
    expect(index.forHan('阜').some(m => m.seal === 'u:3FB00' && m.via === '𨸏')).toBe(true)

    // Shuowen 隸定 and radical-head bridges: 衣→u:3E7B5, 尸→u:3E857, 立→u:3EE0A, 冫→u:3F19A, 歹→u:3DB7C
    expect(index.forHan('衣').some(m => m.seal === 'u:3E7B5' && m.tier === 'editorial')).toBe(true)
    expect(index.forHan('衤').some(m => m.seal === 'u:3E7B5' && m.tier === 'editorial')).toBe(true)
    expect(index.forHan('尸').some(m => m.seal === 'u:3E857' && m.tier === 'editorial')).toBe(true)
    expect(index.forHan('立').some(m => m.seal === 'u:3EE0A' && m.tier === 'editorial')).toBe(true)
    expect(index.forHan('冫').some(m => m.seal === 'u:3F19A' && m.tier === 'editorial')).toBe(true)
    expect(index.forHan('歹').some(m => m.seal === 'u:3DB7C' && m.tier === 'editorial')).toBe(true)
    // Source-owned chars (e.g. 滷) are never hijacked onto another radical head (u:3EF5E 水)
    expect(index.forHan('滷').some(m => m.seal === 'u:3EF5E')).toBe(false)
  })

  it('captures many-to-many Han ↔ Seal correspondences and positional forms', () => {
    // 氵 expands from 水 to u:3EF5E and Sealie left-water templates
    const waterLeft = index.forHan('氵')
    expect(waterLeft.some(m => m.seal === 'u:3EF5E' && m.basis === 'component-form' && m.via === '水')).toBe(true)
    expect(waterLeft.some(m => m.kind === 'template' && m.radical === 'u:3EF5E' && m.slot === 'L')).toBe(true)

    // 月 has both seal 月 (u:3E37E, source) and seal 肉 templates (u:3DBC8, derived)
    const moon = index.forHan('月')
    expect(moon.some(m => m.seal === 'u:3E37E' && m.tier === 'source')).toBe(true)
    expect(moon.some(m => m.kind === 'template' && m.radical === 'u:3DBC8' && m.tier === 'derived')).toBe(true)
  })

  it('supports filtering by tier and kind', () => {
    const sourceOnly = index.forHan('水', { tiers: ['source'] })
    expect(sourceOnly.length).toBeGreaterThan(0)
    expect(sourceOnly.every(m => m.tier === 'source')).toBe(true)

    const templatesOnly = index.forHan('水', { kinds: ['template'] })
    expect(templatesOnly.length).toBeGreaterThan(0)
    expect(templatesOnly.every(m => m.kind === 'template')).toBe(true)
  })

  it('rejects unsupported format versions', () => {
    expect(() => createSealAssociations({ ...doc, format: 99 })).toThrow()
  })

  it('powers bidirectional Han ↔ Small Seal lookup and component search in babelStoneAdapter', async () => {
    const fuHits = sealAssociationNames(index, '福')
    expect(fuHits.some(h => h.char === '\u{3D01E}' && !h.lookup)).toBe(true)

    const fuReverse = sealAssociationNames(index, '\u{3D01E}')
    expect(fuReverse.some(h => h.char === '福' && !h.lookup)).toBe(true)

    const moundHits = sealAssociationNames(index, '阜')
    expect(moundHits.some(h => h.char === '\u{3FB00}' && h.lookup)).toBe(true)

    const adapter = babelStoneAdapter({ sealIdsText, sealAssociations: doc })
    const searchFu = await adapter.search('福')
    expect(searchFu.some(h => h.char === '\u{3D01E}')).toBe(true)

    // Cross-script component search: modern 示 + 田 finds Small Seal 福 (U+3D01E) via kSEAL_MCJK forms
    const byParts = await adapter.containing('示田')
    expect(byParts.items).toContain('\u{3D01E}')
  })
})
