import { describe, expect, it } from 'vitest'
import { change, orderAsEdited, orderById, workingOn } from '@/domain/orders/orders'
import { addCost, addNote, finishStage, setAssignee, setOrderField } from '@/domain/orders/orderWrites'
import { holdServerOrders, setServerOrders, whenOrderHeld } from '@/domain/orders/orderBook'
import { orderFrom, type Lookups } from '@/domain/orders/orders.map'
import { deliveryOf, orderState } from '@/domain/orders/orderState'
import { setServerAuthority } from '@/domain/auth/permissions'
import type { WireOrder } from '@/domain/orders/orders.api'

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

const caps = { view: true, create: true, move: true, moveOwn: true, cancel: true, reopen: true }
const ADMIN = { id: 'acc-admin', r: 'admin', n: 'Owner' }

const connect = (orders: WireOrder[]) => {
  setServerAuthority('acc-admin', ['own', 'all', 'assign', 'pricing', 'orders.view', 'orders.move'])
  setServerOrders({ unread: false, loading: false, caps })
  holdServerOrders(orders.map((w) => orderFrom(w, look)))
}

describe('a server order and the seed overlay', () => {
  it('does not finish a stage on a server order, so the f shortcut cannot invent a move', () => {
    connect([wire()])
    const r = finishStage(ADMIN, 'ORD-00001')
    expect(r.done).toBe(false)
    expect(orderById('ORD-00001')?.stt).toBe('search')
    expect(workingOn('ORD-00001').edits).toEqual({})
  })

  it('refuses every seed-side write against it and leaves the overlay empty', () => {
    connect([wire()])
    expect(setOrderField(ADMIN, 'ORD-00001', 'vs', 'John Smith')).toMatch(/on the server/)
    expect(setOrderField(ADMIN, 'ORD-00001', 'stt', 'sent')).toMatch(/on the server/)
    expect(setAssignee(ADMIN, 'ORD-00001', 'Search', 'x')).toMatch(/on the server/)
    expect(addNote(ADMIN, 'ORD-00001', 'hello')).toMatch(/on the server/)
    expect(addCost(ADMIN, 'ORD-00001', 'Copy', 5)).toMatch(/on the server/)
    expect(workingOn('ORD-00001').edits).toEqual({})
    expect(workingOn('ORD-00001').notes).toEqual([])
  })

  it('ignores an overlay on a server order even if one was written', () => {
    connect([wire()])
    change('ORD-00001', (w) => ({ ...w, edits: { stt: 'sent' } }))
    expect(workingOn('ORD-00001').edits).toEqual({})
    const base = orderById('ORD-00001')
    expect(base && orderAsEdited(base, { edits: { stt: 'sent' }, costs: [], notes: [], events: [] }).stt).toBe('search')
  })
})

describe('server order standing', () => {
  it('reads a cancelled order as cancelled and closed, with no delivery time', () => {
    connect([wire({ status: 'canceled', standing: 'canceled' })])
    const o = orderById('ORD-00001')
    expect(o && orderState(o)).toBe('canceled')
    expect(o?.done).toBe(true)
    expect(o && deliveryOf(o)).toBeUndefined()
  })
})

describe('orders beyond the pages read', () => {
  it('finds an order fetched by number after the book is read', () => {
    connect([wire()])
    const old = orderFrom(wire({ id: 'u9', number: 'ORD-00009' }), look)
    expect(orderById('ORD-00009')).toBeUndefined()
    holdServerOrders([old])
    expect(orderById('ORD-00009')?.id).toBe('ORD-00009')
  })

  it('keeps a held order across a refetch of the book', () => {
    connect([wire()])
    holdServerOrders([orderFrom(wire({ id: 'u9', number: 'ORD-00009' }), look)])
    connect([wire(), wire({ id: 'u2', number: 'ORD-00002' })])
    expect(orderById('ORD-00009')).toBeDefined()
  })

  it('waits until the new order is in the book before the page navigates', async () => {
    connect([wire()])
    const waiting = whenOrderHeld('ORD-00002', 1000)
    connect([wire(), wire({ id: 'u2', number: 'ORD-00002' })])
    await expect(waiting).resolves.toBe(true)
  })

  it('gives up waiting rather than hanging the page', async () => {
    connect([wire()])
    await expect(whenOrderHeld('ORD-00404', 20)).resolves.toBe(false)
  })

  it('answers at once when the order is already there', async () => {
    connect([wire()])
    await expect(whenOrderHeld('ORD-00001', 1000)).resolves.toBe(true)
  })
})
