import { expect, test } from 'bun:test'
import { createBackgroundDrawings, createDrawingOrder } from '../demo/lib/drawing-order.js'

const settle = () => Bun.sleep(1)

test('a drawing asked for while the main one loads starts when it is done', async () => {
  const order = createDrawingOrder()
  /** @type {string[]} */
  const drawn = []
  const draw = order.after(async sequence => { drawn.push(sequence); return sequence })
  order.hold(true)
  const answer = draw('⿰木口')
  await settle()
  expect(drawn).toEqual([])
  order.hold(false)
  expect(await answer).toBe('⿰木口')
  expect(drawn).toEqual(['⿰木口'])
})

test('a drawing asked for with nothing loading starts at once', async () => {
  const order = createDrawingOrder()
  const draw = order.after(async sequence => sequence)
  expect(await draw('⿱艹木')).toBe('⿱艹木')
})

test('a drawing waits again when the main one loads anew before its turn', async () => {
  const order = createDrawingOrder()
  let calls = 0
  const draw = order.after(async () => ++calls)
  order.hold(true)
  const answer = draw('⿰亻哥')
  order.hold(false)
  order.hold(true)
  await settle()
  expect(calls).toBe(0)
  order.hold(false)
  expect(await answer).toBe(1)
})

test('a drawing aborted while it waits never starts', async () => {
  const order = createDrawingOrder()
  let calls = 0
  const draw = order.after(async () => ++calls)
  const controller = new AbortController()
  order.hold(true)
  const answer = draw('⿰木口', { signal: controller.signal })
  controller.abort()
  order.hold(false)
  await expect(answer).rejects.toThrow()
  expect(calls).toBe(0)
})

test('background drawings are made in turn, after every awaited one', async () => {
  const background = createBackgroundDrawings()
  /** @type {string[]} */
  const log = []
  const draw = background.behind(async sequence => { log.push(`start ${sequence}`); await Bun.sleep(2); log.push(`end ${sequence}`); return sequence })
  const icon = Promise.withResolvers(), failing = Promise.withResolvers()
  background.ahead(icon.promise)
  background.ahead(failing.promise).catch(() => {})
  const all = Promise.all([draw('一'), draw('二')])
  icon.resolve(null)
  await settle()
  expect(log).toEqual([])
  failing.reject(new Error('no drawing'))
  expect(await all).toEqual(['一', '二'])
  expect(log).toEqual(['start 一', 'end 一', 'start 二', 'end 二'])
})

test('a background drawing aborted or failed holds up no other', async () => {
  const background = createBackgroundDrawings()
  let calls = 0
  const draw = background.behind(async (/** @type {string} */ sequence, /** @type {{ signal?: AbortSignal }} */ _options = {}) => { calls++; if (sequence === '二') throw new Error('failed'); return sequence })
  const controller = new AbortController()
  const left = draw('一', { signal: controller.signal }), failed = draw('二'), kept = draw('三')
  controller.abort()
  await expect(left).rejects.toThrow()
  await expect(failed).rejects.toThrow('failed')
  expect(await kept).toBe('三')
  expect(calls).toBe(2)
})

test('an icon asked for while the main drawing loads goes before a waiting background drawing', async () => {
  const background = createBackgroundDrawings()
  /** @type {string[]} */
  const log = []
  background.hold(true)
  const sample = background.behind(async sequence => { log.push(sequence) })('⿰木口')
  await settle()
  const icon = Promise.withResolvers()
  background.ahead(icon.promise)
  background.hold(false)
  await settle()
  expect(log).toEqual([])
  icon.resolve(null)
  await sample
  expect(log).toEqual(['⿰木口'])
})
