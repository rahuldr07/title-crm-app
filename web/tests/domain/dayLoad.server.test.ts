import { describe, expect, it } from 'vitest'
import { heldStages, inArrivalOrder, nextInQueue } from '@/domain/orders/dayLoad'
import { allOrders, orderAsEdited } from '@/domain/orders/orders'
import { ASSIGN_STAGES } from '@/data/org'
import { must } from './must'

const base = orderAsEdited(must(allOrders()[0], 'an order'))
const stage = must(ASSIGN_STAGES[0], 'a stage')
const placed = (id: string, recv: Date, done: boolean) => ({
  ...base,
  id,
  recv,
  done,
  a: { [stage]: 'p1' },
})

describe('what a person holds on their desk', () => {
  const today = '2026-08-03'
  const earlier = new Date(2026, 6, 20, 10)
  const open = placed('SRV-1', earlier, false)
  const shipped = placed('SRV-2', earlier, true)

  it('is only what arrived today on the seed', () => {
    expect(heldStages({ id: 'p1' }, [open], false, today)).toEqual([])
  })

  it('keeps unfinished stages from earlier days on the server', () => {
    const held = heldStages({ id: 'p1' }, [open], true, today)
    expect(held.map((i) => i.o.id)).toEqual(['SRV-1'])
    expect(held[0]?.fin).toBe(false)
  })

  it('drops stages finished on earlier days on the server', () => {
    expect(heldStages({ id: 'p1' }, [shipped], true, today)).toEqual([])
  })
})

describe('the order the n key opens', () => {
  const today = '2026-08-03'
  const earlier = new Date(2026, 6, 20, 10)
  const carried = placed('SRV-1', earlier, false)
  const arrived = placed('SRV-3', new Date(2026, 7, 3, 9), false)

  it('follows the queue My work shows, carried stages included, on the server', () => {
    const queue = heldStages({ id: 'p1' }, [arrived, carried], true, today)
    expect(nextInQueue(queue, 'SRV-3')?.id).toBe('SRV-1')
    expect(nextInQueue(queue, 'SRV-1')?.id).toBe('SRV-3')
  })

  it('has nothing to open when the only waiting stage is the one on screen', () => {
    const queue = heldStages({ id: 'p1' }, [carried], true, today)
    expect(nextInQueue(queue, 'SRV-1')).toBeNull()
  })

  it('does not reach carried stages on the seed', () => {
    const queue = heldStages({ id: 'p1' }, [carried, arrived], false, today)
    expect(nextInQueue(queue, 'SRV-3')).toBeNull()
  })

  it('is the next waiting item of the queue My work shows, from any opened order', () => {
    const third = placed('SRV-4', new Date(2026, 7, 3, 11), false)
    const held = heldStages({ id: 'p1' }, [third, arrived, carried], true, today)
    const shown = inArrivalOrder(held)
    for (const [at, item] of shown.entries()) {
      const after = [...shown.slice(at + 1), ...shown.slice(0, at)].find((i) => !i.fin && i.o.id !== item.o.id)
      expect(nextInQueue(held, item.o.id)?.id).toBe(after?.o.id)
    }
  })
})
