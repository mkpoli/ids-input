import { expect, it } from 'bun:test'
import { createDrawer } from '@han-compose/composer'
import { createIconDrawings } from '../demo/lib/icons.js'
import { sharedWorker } from '../demo/lib/shared-worker.js'

/** A maker of workers that answer when told to. */
function workers() {
  const made = []
  const make = () => {
    const worker = { asked: [], ended: false, onmessage: null, onerror: null, postMessage(message) { this.asked.push(message) }, terminate() { this.ended = true },
      answer(sequence) { this.onmessage({ data: { id: this.asked.find(message => message.sequence === sequence).id, drawn: { d: sequence } } }) } }
    made.push(worker)
    return worker
  }
  return { made, make }
}
const drawers = (make, count) => { const line = sharedWorker(make); return Array.from({ length: count }, () => createDrawer(line, 'https://example.org/export/')) }

it('answers each drawer its own drawing from one worker, in any order', async () => {
  const { made, make } = workers(), [a, b] = drawers(make, 2)
  const sketches = []
  const first = a.draw('甲', sketch => sketches.push(sketch)), second = b.draw('乙')
  expect(made).toHaveLength(1)
  made[0].onmessage({ data: { id: made[0].asked[0].id, sketch: ['甲'] } })
  made[0].answer('乙')
  made[0].answer('甲')
  expect([(await first).drawn.d, (await second).drawn.d]).toEqual(['甲', '乙'])
  expect(sketches).toEqual([['甲']])
})

it('keeps the worker for the drawings still wanted, and ends it with the last', async () => {
  const { made, make } = workers(), [a, b] = drawers(make, 2)
  const first = a.draw('甲'), second = b.draw('乙')
  a.cancel()
  expect((await first).status).toBe('cancelled')
  expect(made[0].ended).toBe(false)
  made[0].answer('甲')
  b.cancel()
  expect((await second).status).toBe('cancelled')
  expect(made[0].ended).toBe(true)
  const third = a.draw('丙')
  expect(made).toHaveLength(2)
  made[1].answer('丙')
  expect((await third).drawn.d).toBe('丙')
})

it('ends the worker once only a dropped drawing is left in it', async () => {
  const { made, make } = workers(), [a, b] = drawers(make, 2)
  a.draw('甲')
  const second = b.draw('乙')
  a.cancel()
  made[0].answer('乙')
  expect((await second).status).toBe('composed')
  expect(made[0].ended).toBe(true)
  const again = a.draw('甲')
  expect(made).toHaveLength(2)
  made[1].answer('甲')
  expect((await again).status).toBe('composed')
})

it('fails every drawing in progress when the worker fails, and starts another', async () => {
  const { made, make } = workers(), [a, b] = drawers(make, 2)
  const both = [a.draw('甲'), b.draw('乙')]
  made[0].onerror({ message: 'gone' })
  expect((await Promise.all(both)).map(answer => answer.status)).toEqual(['failed', 'failed'])
  const again = b.draw('乙')
  expect(made).toHaveLength(2)
  made[1].answer('乙')
  expect((await again).status).toBe('composed')
})

it('draws as many icons at once as it has drawers, each sequence once', async () => {
  const asked = [], done = new Map()
  const draw = sequence => { asked.push(sequence); return new Promise(resolve => done.set(sequence, resolve)) }
  const icons = createIconDrawings([draw, draw])
  const answers = ['甲', '乙', '丙', '甲'].map(sequence => icons(sequence))
  await Bun.sleep(0)
  expect(asked).toEqual(['甲', '乙'])
  done.get('乙')('B')
  await Bun.sleep(0)
  expect(asked).toEqual(['甲', '乙', '丙'])
  done.get('甲')('A'); done.get('丙')('C')
  expect(await Promise.all(answers)).toEqual(['A', 'B', 'C', 'A'])
  expect(asked).toHaveLength(3)
})
