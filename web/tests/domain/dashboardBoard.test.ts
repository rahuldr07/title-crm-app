import { describe, expect, it } from 'vitest'
import type { Order } from '@/data/types'
import { allOrders } from '@/domain/orders/orders'
import { orderState } from '@/domain/orders/orderState'
import { boardOrders, boardTitle, waitingSummary } from '@/features/production/dashboard/dashboard'

const orders: Order[] = allOrders()
const code = (c: string) => c.toUpperCase()

describe('the dashboard board', () => {
  it('lists late orders for the past-due tile', () => {
    const late = boardOrders(orders, 'late', [])
    expect(late.length).toBeGreaterThan(0)
    expect(late.every((o) => orderState(o) === 'late')).toBe(true)
  })

  it('lists every order that is not done for the open tile', () => {
    expect(boardOrders(orders, 'open', [])).toHaveLength(orders.filter((o) => !o.done).length)
  })

  it('narrows to the chosen stages inside the tile', () => {
    const stage = boardOrders(orders, 'open', [])[0]?.stt ?? ''
    const only = boardOrders(orders, 'open', [stage])
    expect(only.length).toBeGreaterThan(0)
    expect(only.every((o) => o.stt === stage)).toBe(true)
  })

  it('lists every open order in a waiting status for the waiting tile, and sums them by status', () => {
    const waiting = boardOrders(orders, 'waiting', [])
    expect(waiting.length).toBeGreaterThan(0)
    expect(waiting.every((o) => ['hold', 'docreq', 'fee', 'eff', 'clar'].includes(o.stt))).toBe(true)
    expect(waitingSummary(orders, code)).toMatch(/^\d+ [A-Z]+/)
  })

  it('names the tile and the stages in the heading', () => {
    expect(boardTitle('late', 2, [], code)).toBe('Past due — needs attention first')
    expect(boardTitle('late', 1, ['a', 'b'], code)).toBe('Past due in A, B — 1 order')
  })
})
