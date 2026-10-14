import { describe, expect, it } from 'vitest'
import { amountOf, clientFrom, productFrom, rulesFrom, statusRowsFrom, usd } from '@/domain/clients/clients.map'
import type { WireClient, WireProduct, WirePromise, WireStatus } from '@/domain/clients/clients.api'

const wireClient = (over: Partial<WireClient> = {}): WireClient => ({
  id: 'c1',
  code: 'MGR',
  name: 'Meridian Group',
  active: true,
  invoices_every_order: false,
  priority_divisor: null,
  rush_divisor: null,
  rush_minimum_hours: null,
  timezone: 'America/New_York',
  ...over,
})

const wireProduct = (over: Partial<WireProduct> = {}): WireProduct => ({ id: 'p1', code: 'FS', name: 'Full search', active: true, ...over })

const wireRule = (over: Partial<WirePromise> = {}): WirePromise => ({ id: 'r1', client_id: null, product_id: null, promise_hours: 24, ...over })

const wireStatus = (over: Partial<WireStatus> = {}): WireStatus => ({
  id: 's1',
  code: 'search',
  name: 'Search',
  kind: 'main',
  position: 1,
  pauses_clock: false,
  needs_reason: false,
  is_locked: false,
  ...over,
})

describe('clientFrom', () => {
  it('carries the server id, name, code and active flag', () => {
    const c = clientFrom(wireClient({ active: false }))
    expect(c).toMatchObject({ id: 'c1', n: 'Meridian Group', dn: 'MGR', active: false })
  })

  it('reads invoicing every order as per-order terms', () => {
    expect(clientFrom(wireClient({ invoices_every_order: true })).terms).toBe('Per order')
    expect(clientFrom(wireClient()).terms).toBe('Net 30')
  })

  it('leaves figures the server does not hold undefined, never zero', () => {
    const c = clientFrom(wireClient())
    expect([c.orders, c.inv, c.total, c.paid]).toEqual([undefined, undefined, undefined, undefined])
  })

  it('carries the client’s tier terms', () => {
    const c = clientFrom({ ...wireClient(), priority_divisor: 3, rush_divisor: 6, rush_minimum_hours: 2 })
    expect([c.priorityDivisor, c.rushDivisor, c.rushMinimumHours]).toEqual([3, 6, 2])
  })
})

describe('productFrom', () => {
  it('uses the code as the id the screens already key on', () => {
    expect(productFrom(wireProduct())).toEqual({ id: 'FS', n: 'Full search', fee: 0, h: 0 })
  })
})

describe('rulesFrom', () => {
  const clients = [wireClient()]
  const products = [wireProduct()]

  it('names the client and product and orders the most specific first', () => {
    const rows = rulesFrom(
      [wireRule(), wireRule({ id: 'r2', client_id: 'c1', product_id: 'p1', promise_hours: 48 }), wireRule({ id: 'r3', client_id: 'c1' })],
      clients,
      products,
    )
    expect(rows.map((r) => [r.id, r.cl, r.pr, r.h])).toEqual([
      ['r2', 'Meridian Group', 'FS', 48],
      ['r3', 'Meridian Group', 'Any', 24],
      ['r1', '—  (default)', 'Any', 24],
    ])
  })

  it('keeps a product-only rule above the fallback', () => {
    const rows = rulesFrom([wireRule(), wireRule({ id: 'r4', product_id: 'p1', promise_hours: 72 })], clients, products)
    expect(rows.map((r) => r.id)).toEqual(['r4', 'r1'])
    expect(rows[0]?.cl.startsWith('—')).toBe(true)
  })
})

describe('statusRowsFrom', () => {
  it('orders by position and maps codes to the keys the board uses', () => {
    const rows = statusRowsFrom(
      [
        wireStatus({ id: 'b', code: 'search_qc', name: 'Search QC', position: 3 }),
        wireStatus({ id: 'a', code: 'search', position: 1 }),
        wireStatus({ id: 'c', code: 'custom', name: 'Custom', position: 4 }),
      ],
      [['search', ['Search', '#3B82F6']]],
    )
    expect(rows.map(([k, [n]]) => [k, n])).toEqual([
      ['search', 'Search'],
      ['sq', 'Search QC'],
      ['custom', 'Custom'],
    ])
    expect(rows[0]?.[1][1]).toBe('#3B82F6')
    expect(rows[1]?.[1][1]).toBe('#6366F1')
  })
})

describe('amountOf', () => {
  it('writes an exact two-decimal string without going through a float', () => {
    expect(amountOf('29')).toBe('29.00')
    expect(amountOf(' 29.5 ')).toBe('29.50')
    expect(amountOf('0.10')).toBe('0.10')
    expect(amountOf('123456789012.99')).toBe('123456789012.99')
  })

  it('refuses what is not dollars and cents', () => {
    for (const bad of ['', '-1', '1.234', '1,000', '01', 'abc', '1e3', '1000000000000']) expect(amountOf(bad)).toBeNull()
  })
})

describe('usd', () => {
  it('groups thousands and keeps both decimals', () => {
    expect(usd('85.00')).toBe('$85.00')
    expect(usd('13945.9')).toBe('$13,945.90')
    expect(usd('1234567890123.45')).toBe('$1,234,567,890,123.45')
  })

  it('does not round a long decimal string through a float', () => {
    expect(usd('9007199254740993.10')).toBe('$9,007,199,254,740,993.10')
  })

  it('leaves what it cannot read as it came', () => {
    expect(usd('n/a')).toBe('n/a')
  })
})
