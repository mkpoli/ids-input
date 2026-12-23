import { expect, it } from 'bun:test'
import { write } from '../src/core/ids.js'
import { chooseVariation, variationFamiliesOfPart } from '../src/core/variation-families.js'

const suiFamilies = part => variationFamiliesOfPart(part).filter(f => f.occurrence?.kind === 'sui')

it('offers the 夂/夊/攵/文/攴 forms on a character and writes back the chosen one', () => {
  for (const [host, path, current, form, written] of /** @type {const} */ ([
    ['夂', [], 'zhi', 'sui', '夊'],
    ['冬', [0], 'zhi', 'sui-hooked', '⿱&VR-5902-02;⺀'],
    ['紋', [1], 'wen', 'wen-hooked', '⿰糹&VR-5902-06;'],
    ['愛', [2, 1], 'zhi', 'sui', '⿳爫冖⿱心夊'],
  ])) {
    const [family] = suiFamilies(host)
    expect(family.occurrence).toMatchObject({ path: [...path], form: current })
    expect(family.forms.every(f => f.outline?.d)).toBe(true)
    const next = chooseVariation(host, family, form)
    expect(write(next)).toBe(written)
    // The written form is found again, so it can be switched back.
    expect(suiFamilies(next)[0].occurrence).toMatchObject({ path: [...path], form })
  }
})
