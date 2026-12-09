import { describe, expect, test } from 'bun:test'
import survey from '../demo/lib/ids-databases.json' with { type: 'json' }

describe('ids-databases appendix dataset', () => {
  test('contains all five aligned local databases and positive shared count', () => {
    expect(survey.db_names).toEqual(['CHISE-UCS', 'BabelStone', 'yibai-lv0', 'yibai-lv1', 'yibai-lv2'])
    expect(survey.shared_count).toBeGreaterThan(95_000)
  })

  test('pairwise similarity matrices are 5x5 symmetric with 100% diagonal', () => {
    for (const key of ['exact', 'top_op', 'leaf_jaccard']) {
      const m = survey.matrices[/** @type {'exact' | 'top_op' | 'leaf_jaccard'} */ (key)]
      expect(m.length).toBe(5)
      for (let i = 0; i < 5; i++) {
        expect(m[i].length).toBe(5)
        expect(m[i][i]).toBe(100)
        for (let j = 0; j < 5; j++) expect(m[i][j]).toBe(m[j][i])
      }
    }
  })

  test('includes disagreement breakdown, examples, and han-compose drawn overrides', () => {
    expect(Object.keys(survey.disagree_chise_babel).length).toBeGreaterThan(3)
    expect(survey.examples.length).toBeGreaterThanOrEqual(20)
    expect(survey.han_compose_drawn.length).toBeGreaterThan(0)
  })
})
