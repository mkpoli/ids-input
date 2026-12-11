import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import survey from '../demo/lib/ids-databases.json' with { type: 'json' }
import surveyManifest from '../data/open-survey/manifest.json' with { type: 'json' }

describe('ids-databases appendix dataset', () => {
  test('contains all ten empirically aligned corpora and positive core shared count', () => {
    expect(survey.db_names).toEqual([
      'CHISE-UCS',
      'BabelStone',
      'cjkvi-ids',
      'hfhchan/ids',
      'yibai-lv0',
      'yibai-lv1',
      'yibai-lv2',
      'cjk-decomp',
      'MakeMeAHanzi',
      'KanjiVG',
    ])
    expect(survey.shared_count).toBeGreaterThan(95_000)
  })

  test('pairwise similarity and overlap matrices are 10x10 symmetric', () => {
    const n = survey.db_names.length
    for (const key of ['exact', 'top_op', 'leaf_jaccard']) {
      const m = survey.matrices[/** @type {'exact' | 'top_op' | 'leaf_jaccard'} */ (key)]
      expect(m.length).toBe(n)
      for (let i = 0; i < n; i++) {
        expect(m[i].length).toBe(n)
        expect(m[i][i]).toBe(100)
        for (let j = 0; j < n; j++) expect(m[i][j]).toBe(m[j][i])
      }
    }
    const ov = survey.matrices.overlap
    expect(ov.length).toBe(n)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        expect(ov[i][j]).toBe(ov[j][i])
        expect(ov[i][j]).toBeGreaterThan(0)
      }
    }
  })

  test('includes UPGMA tree, disagreement breakdown, examples, and han-compose drawn overrides', () => {
    expect(survey.upgma_tree.members.length).toBe(10)
    expect(survey.upgma_tree.height).toBeGreaterThan(0.15)
    expect(Object.keys(survey.disagree_chise_babel).length).toBeGreaterThan(3)
    expect(survey.examples.length).toBeGreaterThanOrEqual(20)
    expect(survey.han_compose_drawn.length).toBeGreaterThan(0)
  })

  test('open-survey manifest matches demo/lib/ids-databases.json bytes and sha256', () => {
    const raw = readFileSync(new URL('../demo/lib/ids-databases.json', import.meta.url))
    const sha256 = createHash('sha256').update(raw).digest('hex')
    expect(surveyManifest.format).toBe('ids-input/ids-databases-survey')
    expect(surveyManifest.counts.corpora).toBe(survey.db_names.length)
    expect(surveyManifest.counts.sharedCore).toBe(survey.shared_count)
    expect(surveyManifest.files).toEqual([
      { name: 'ids-databases.json', bytes: raw.length, sha256, type: 'application/json' },
    ])
  })
})
