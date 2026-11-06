import { describe, expect, it } from 'vitest'
import { allOrders, orderById } from '@/domain/orders/orders'
import { currentSla, setSlaHours } from '@/domain/assignment/turnaround'
import { slaRuleFor } from '@/domain/assignment/sla'
import { board } from '@/domain/assignment/engine'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin' }

describe('a turnaround change', () => {
  it('keeps the due an order was promised when it arrived, for the run and the seed alike', () => {
    const arrival = must(allOrders().find((o) => !o.done && board().run.today.some((a) => a.id === o.id)), 'an arrival from the run')
    const worked = must(orderById('4192254-2'), 'a worked seed order')
    const before = [arrival.due.getTime(), worked.due.getTime()]
    const i = currentSla().indexOf(slaRuleFor(arrival.cl, arrival.pr))
    expect(setSlaHours(ADMIN, i, String(slaRuleFor(arrival.cl, arrival.pr).h + 24))).toBeNull()
    const after = must(orderById(arrival.id), 'the arrival again')
    expect([after.due.getTime(), must(orderById('4192254-2'), 'again').due.getTime()]).toEqual(before)
    expect(must(allOrders().find((o) => o.id === arrival.id), 'listed').due.getTime()).toBe(before[0])
  })
})
