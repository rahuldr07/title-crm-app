import { describe, expect, it } from 'vitest'
import { now } from '@/shared/lib/clock'
import { allOrders } from '@/domain/orders/orders'
import { matchesPill, myQueue, orderViewer } from '@/domain/orders/ordersFilter'
import { seedList, viewQuery, type SeedContext } from '@/domain/orders/ordersQuery'
import { openByCounty } from '@/features/reference/counties/counties'
import { STAFF } from '@/data/people'

const NOW = now()
const people = ['us', 'jr', 'vs'].map((id) => STAFF.find((p) => p.id === id)!)

describe('my orders mean one thing on every screen', () => {
  for (const person of people) {
    const viewer = orderViewer(person, false)
    const ctx: SeedContext = { viewer, at: NOW, signals: () => [], nameOf: (id) => id }
    const list = seedList(allOrders(), viewQuery('mine-now', { limit: 100, counts: true }), ctx)
    const own = seedList(allOrders(), viewQuery(viewer.qc ? 'to-check' : 'mine-now', { limit: 100 }), ctx).rows.map((o) => o.id)
    const queue = myQueue(list.rows, person.id).map((i) => i.o.id)

    it(`${person.n}: My work lists every order Orders lists as theirs`, () => {
      expect(queue.length).toBeGreaterThan(0)
      expect(own.every((id) => queue.includes(id))).toBe(true)
      expect([...queue].sort()).toEqual(list.rows.map((o) => o.id).sort())
    })

    it(`${person.n}: the tab count, the county counts and My work agree`, () => {
      expect(list.counts?.view['mine-now']).toBe(queue.length)
      const counties = [...openByCounty(list.counts?.county ?? {}).values()].reduce((a, b) => a + b, 0)
      expect(counties).toBe(list.rows.filter((o) => o.co).length)
    })
  }

  it('puts the late Search QC order in JP’s queue and Vikki’s Doc Req order in hers', () => {
    const jp = myQueue(allOrders(), 'jr').map((i) => i.o.id)
    expect(jp).toContain('4192033-2')
    const vikki = myQueue(allOrders(), 'vs')
    expect(vikki.map((i) => i.o.id)).toEqual(expect.arrayContaining(['4192337-1', '4192361-1']))
    expect(vikki.find((i) => i.o.id === '4192361-1')).toMatchObject({ stage: 'Doc Req', waits: true })
    expect(vikki.at(-1)?.waits).toBe(true)
  })

  it('keeps a Doc Req order out of the stage holder’s own list and in their waiting list', () => {
    const o = allOrders().find((x) => x.id === '4192361-1')!
    const pavan = orderViewer({ id: 'pn' }, false)
    expect(matchesPill(o, 'mine-now', pavan, NOW)).toBe(false)
    expect(matchesPill(o, 'my-waiting', pavan, NOW)).toBe(true)
    expect(matchesPill(o, 'my-waiting', orderViewer({ id: 'vs' }, false), NOW)).toBe(false)
  })
})
