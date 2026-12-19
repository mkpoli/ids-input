import { expect, it } from 'bun:test'
import { OPERATORS } from '../src/core/ids.js'
import { facesFor } from '../worker/fonts.js'

it('loads real IDC glyphs from one dedicated face for all 18 operators', async () => {
  const requests = []
  const env = { ASSETS: { fetch: async url => {
    requests.push(url.pathname)
    return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'font/ttf' } })
  } } }
  const { familyOf } = await facesFor(env, OPERATORS.map(([operator]) => operator).join(''))
  for (const [operator] of OPERATORS) expect(familyOf(operator)).toBe('IDS Operators')
  expect(requests.filter(path => path.endsWith('/operators.ttf'))).toHaveLength(1)
  expect(requests.some(path => path.includes('/unicode/'))).toBe(false)
})

it('routes Plane 1 emoji (including VS16) to unicode fallback shards and keeps Plane 2 CJK on planes', async () => {
  const requests = []
  const env = { ASSETS: { fetch: async url => {
    requests.push(url.pathname)
    return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'font/ttf' } })
  } } }
  const { familyOf } = await facesFor(env, '⿰⿱🐱🍽️⿳亠⿶凵🐳⿲🔥🔥🔥❤️𠀀\u{317AB}')
  expect(familyOf('🐱')).toBe('IDS Fallback 1f4')
  expect(familyOf('🍽')).toBe('IDS Fallback 1f3')
  expect(familyOf('🍽️')).toBe('IDS Fallback 1f3')
  expect(familyOf('🐳')).toBe('IDS Fallback 1f4')
  expect(familyOf('🔥')).toBe('IDS Fallback 1f5')
  expect(familyOf('❤️')).toBe('IDS Fallback 027')
  expect(familyOf('𠀀')).toBe('Plangothic Planes')
  expect(familyOf('\u{317AB}')).toBe('Plangothic Planes')
  expect(requests.some(path => path.endsWith('/unicode/1f3.ttf'))).toBe(true)
  expect(requests.some(path => path.endsWith('/unicode/1f4.ttf'))).toBe(true)
  expect(requests.some(path => path.endsWith('/unicode/1f5.ttf'))).toBe(true)
  expect(requests.some(path => path.endsWith('/unicode/027.ttf'))).toBe(true)
})
