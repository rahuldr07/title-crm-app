import { describe, expect, it } from 'vitest'
import { dayAssigns } from '@/features/insight/reports/day/intake'
import { liveWork } from '@/domain/orders/liveWork'
import { addOrder, allOrders, nextOrderId } from '@/domain/orders/orders'
import { setAssignments } from '@/domain/orders/orderWrites'
import { iso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { ORDERS } from '@/data/production'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const today = () => iso(now())

describe('Reports › Assigned counts the orders as they stand', () => {
  it('agrees with the work report for today', () => {
    expect(dayAssigns(allOrders(), today()).length).toBe(liveWork().tasks.length)
  })

  it('takes in an order taken in on screen and a hand assignment', () => {
    const before = dayAssigns(allOrders(), today()).length
    const id = nextOrderId()
    expect(addOrder(ADMIN, { ...must(ORDERS[0], 'seed'), id, recv: now(), a: {} })).toBeNull()
    expect(setAssignments(ADMIN, id, { Search: 'us', 'Search QC': 'kb', Typing: 'dk', 'Typing QC': 'md', RTS: 'gk' }, { overTarget: true })).toBeNull()
    const after = dayAssigns(allOrders(), today())
    expect(after.length).toBe(before + 5)
    expect(after.filter((a) => a.o.id === id && a.stage === 'Search').map((a) => a.who)).toEqual(['us'])
    expect(after.length).toBe(liveWork().tasks.length)
  })

  it('lists every day on file under “all”', () => {
    expect(dayAssigns(allOrders(), 'all').length).toBeGreaterThanOrEqual(dayAssigns(allOrders(), today()).length)
  })
})
