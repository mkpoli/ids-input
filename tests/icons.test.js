import { expect, test } from 'bun:test'
import { createDrawingOrder } from '../demo/lib/drawing-order.js'
import { createIconDrawings } from '../demo/lib/icons.js'
import { tabRenderPriority } from '../demo/lib/tabs.js'

test('a failed drawing is asked again', async () => {
  let calls = 0
  const draw = createIconDrawings(async () => {
    if (++calls === 1) throw new Error('temporary')
    return { d: 'M0 0L1 1' }
  })
  expect(await draw('⿰木口')).toBeNull()
  expect(await draw('⿰木口')).toEqual({ d: 'M0 0L1 1' })
  expect(calls).toBe(2)
})

test('a drawing is cached, and a waiting sequence is asked once', async () => {
  let calls = 0
  const draw = createIconDrawings(async () => { calls++; await Bun.sleep(1); return { d: 'M0 0' } })
  const [a, b] = await Promise.all([draw('⿱木林'), draw('⿱木林')])
  expect(a).toEqual(b)
  expect(await draw('⿱木林')).toEqual({ d: 'M0 0' })
  expect(calls).toBe(1)
})

test('an aborted request leaves the queue before it is drawn', async () => {
  const calls = []
  const draw = createIconDrawings(async (sequence) => {
    calls.push(sequence)
    await Bun.sleep(5)
    return { d: sequence }
  })
  const first = draw('⿰木口')
  const controller = new AbortController()
  const second = draw('⿱木林', { signal: controller.signal })
  controller.abort()
  expect(await second).toBeNull()
  expect(await first).toEqual({ d: '⿰木口' })
  expect(calls).toEqual(['⿰木口'])
})

test('an aborted drawing in progress answers null', async () => {
  const draw = createIconDrawings((sequence, { signal } = {}) => new Promise((resolve, reject) => {
    signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
  }))
  const controller = new AbortController()
  const answer = draw('⿰木口', { signal: controller.signal })
  await Bun.sleep(1)
  controller.abort()
  expect(await answer).toBeNull()
})

test('tabRenderPriority orders current tab first, then expands outward favouring earlier tabs', () => {
  const order = (count, active) => Array.from({ length: count }, (_, i) => i)
    .sort((a, b) => tabRenderPriority(a, active) - tabRenderPriority(b, active))
  expect(order(7, 4)).toEqual([4, 3, 5, 2, 6, 1, 0])
  expect(order(5, 4)).toEqual([4, 3, 2, 1, 0])
  expect(order(5, 0)).toEqual([0, 1, 2, 3, 4])
})

test('queued drawings run in priority order when enqueued in tab order', async () => {
  const drawn = []
  const draw = createIconDrawings(async (sequence) => {
    drawn.push(sequence)
    await Bun.sleep(1)
    return { d: sequence }
  })
  const tabs = ['t0', 't1', 't2', 't3', 't4', 't5', 't6']
  await Promise.all(tabs.map((seq, i) => draw(seq, { priority: tabRenderPriority(i, 4) })))
  expect(drawn).toEqual(['t4', 't3', 't5', 't2', 't6', 't1', 't0'])
})

test('dynamic priority reorders remaining queued tabs when the active tab changes', async () => {
  let active = 5
  const drawn = []
  const draw = createIconDrawings(async (sequence) => {
    drawn.push(sequence)
    if (sequence === 't5') active = 1
    await Bun.sleep(1)
    return { d: sequence }
  })
  const tabs = ['t0', 't1', 't2', 't3', 't4', 't5']
  await Promise.all(tabs.map((seq, i) => draw(seq, { priority: () => tabRenderPriority(i, active) })))
  expect(drawn).toEqual(['t5', 't1', 't0', 't2', 't3', 't4'])
})

test('shared sequence uses the highest caller priority and survives one caller aborting', async () => {
  const drawn = []
  const draw = createIconDrawings(async (sequence) => {
    drawn.push(sequence)
    await Bun.sleep(2)
    return { d: sequence }
  })
  const lowAbort = new AbortController()
  const p0 = draw('other', { priority: 2 })
  const pLow = draw('shared', { priority: 10, signal: lowAbort.signal })
  const pHigh = draw('shared', { priority: 0 })
  lowAbort.abort()
  expect(await pLow).toBeNull()
  expect(await pHigh).toEqual({ d: 'shared' })
  expect(await p0).toEqual({ d: 'other' })
  expect(drawn).toEqual(['shared', 'other'])
})

test('switching active tab while held renders the new active tab first once released', async () => {
  const order = createDrawingOrder()
  order.hold(true)
  let active = 'old'
  const drawn = []
  const draw = createIconDrawings(async sequence => {
    drawn.push(sequence)
    return { d: sequence }
  }, { gate: order.run })
  const first = draw('old', { priority: () => active === 'old' ? 0 : 1 })
  const second = draw('new', { priority: () => active === 'new' ? 0 : 1 })
  await Bun.sleep(1)
  active = 'new'
  order.hold(false)
  await Promise.all([first, second])
  expect(drawn).toEqual(['new', 'old'])
})

test('a drawing dropped and asked for again within its grace is made once', async () => {
  const signals = [], done = []
  const draw = createIconDrawings((sequence, { signal } = {}) => { signals.push(signal); return new Promise(resolve => done.push(resolve)) }, { grace: 20 })
  const left = new AbortController()
  const first = draw('⿰木口', { signal: left.signal })
  await Bun.sleep(1)
  left.abort()
  expect(await first).toBeNull()
  const again = draw('⿰木口')
  await Bun.sleep(40)
  expect(signals[0].aborted).toBe(false)
  done[0]('drawn')
  expect(await again).toBe('drawn')
  expect(signals).toHaveLength(1)
})

test('each time a drawing is dropped it has its whole grace', async () => {
  const signals = []
  const draw = createIconDrawings((sequence, { signal } = {}) => { signals.push(signal); return new Promise(() => {}) }, { grace: 200 })
  const drop = async () => { const left = new AbortController(); void draw('⿰木口', { signal: left.signal }); await Bun.sleep(1); left.abort() }
  await drop()
  await Bun.sleep(120)
  await drop()
  await Bun.sleep(120)
  expect(signals).toHaveLength(1)
  expect(signals[0].aborted).toBe(false)
  await Bun.sleep(120)
  expect(signals[0].aborted).toBe(true)
})

test('a drawing nobody asks for again ends after its grace', async () => {
  const signals = []
  const draw = createIconDrawings((sequence, { signal } = {}) => { signals.push(signal); return new Promise(() => {}) }, { grace: 20 })
  const left = new AbortController()
  void draw('⿰木口', { signal: left.signal })
  await Bun.sleep(1)
  left.abort()
  expect(signals[0].aborted).toBe(false)
  await Bun.sleep(40)
  expect(signals[0].aborted).toBe(true)
})

test('says when there are icons to draw and when they are all done', async () => {
  const heard = []
  const draw = createIconDrawings(async sequence => { if (sequence === '丙') throw new Error('gone'); return sequence }, { onbusy: busy => heard.push(busy) })
  await Promise.all(['甲', '乙', '丙'].map(sequence => draw(sequence)))
  expect(heard).toEqual([true, false])
  const left = new AbortController()
  const dropped = draw('丁', { signal: left.signal })
  left.abort()
  await dropped
  expect(heard).toEqual([true, false, true, false])
})
