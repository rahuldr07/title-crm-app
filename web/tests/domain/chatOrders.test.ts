import { describe, expect, it } from 'vitest'
import { allOrders, ordersFor } from '@/domain/orders/orders'
import { holdServerOrders, setServerOrders } from '@/domain/orders/orderBook'
import { orderFrom, type Lookups } from '@/domain/orders/orders.map'
import { ownerOf } from '@/domain/orders/ordersFilter'
import type { WireOrder } from '@/domain/orders/orders.api'

const UMA = { id: 'us', r: 'staff', n: 'Uma Sankar' }
const caps = { view: true, create: true, move: true, moveOwn: true, cancel: true, reopen: true }
const offered = (orders: readonly { id: string }[], q: string): string[] =>
  orders
    .map((o) => o.id)
    .filter((id) => id.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 8)

const look: Lookups = { clients: new Map([['c1', 'Meridian']]), products: new Map([['p1', 'FS']]), counties: new Map(), statuses: (k) => k }

const wire = (over: Partial<WireOrder> = {}): WireOrder =>
  ({
    id: 'u1',
    number: 'ORD-00001',
    client_id: 'c1',
    product_id: 'p1',
    client_code: 'MGR',
    client_name: 'Meridian',
    product_code: 'FS',
    product_name: 'Full search',
    client_file_number: null,
    tier: 'standard',
    status: 'search',
    resume_status: null,
    standing: 'open',
    sla_standing: 'on_track',
    property_street: '12 Main St',
    property_city: 'Johnstown',
    property_state: 'PA',
    property_zip: null,
    county_id: null,
    received_at: '2026-08-03T14:00:00Z',
    promise_hours: 24,
    turnaround_hours: 24,
    due_at: '2026-08-04T14:00:00Z',
    paused_at: null,
    delivered_at: null,
    delivery_method: null,
    parcel_number: null,
    effective_on: null,
    instructions: null,
    rate_card_id: null,
    fee: null,
    fee_breakdown: null,
    cancelled_at: null,
    cancelled_by_id: null,
    cancel_reason: null,
    cancel_note: null,
    reopened_at: null,
    reopened_by_id: null,
    reopen_reason: null,
    reopen_note: null,
    lock_version: 1,
    sent_back: false,
    charge_count: 0,
    stages: [],
    ...over,
  })

describe('the # suggestions leave out an order the person cannot open', () => {
  it('on the seed, offer only the orders the person is on', () => {
    const hidden = allOrders().find((o) => !Object.values(o.a).includes(UMA.id))
    expect(hidden).toBeDefined()
    const mine = ordersFor(UMA, allOrders())
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.some((o) => o.id === hidden?.id)).toBe(false)
    expect(offered(mine, hidden?.id ?? '')).toEqual([])
    const own = mine.find((o) => ownerOf(o) === UMA.id)
    expect(offered(mine, own?.id ?? '-')).toContain(own?.id)
  })

  it('on the server, offer only what the server sent, never a seed order', () => {
    const seed = allOrders()[0]?.id ?? ''
    setServerOrders(caps)
    holdServerOrders([orderFrom(wire({ number: 'ORD-00077' }), look)])
    expect(allOrders().map((o) => o.id)).toEqual(['ORD-00077'])
    expect(offered(allOrders(), 'ORD')).toEqual(['ORD-00077'])
    expect(offered(allOrders(), seed)).toEqual([])
  })
})
