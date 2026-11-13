import { describe, expect, it } from 'vitest'
import { ambiguousFailure, attemptKey, madeByAttempt, searchTermFor } from '@/domain/orders/createLookup'
import type { NewOrderBody, WireOrder } from '@/domain/orders/orders.api'

const body = (over: Partial<NewOrderBody> = {}): NewOrderBody => ({
  client_id: 'c1',
  product_id: 'p1',
  tier: 'standard',
  property_street: '12 Main St',
  property_city: 'Johnstown',
  property_state: 'PA',
  ...over,
})

const order = (over: Partial<WireOrder> = {}) =>
  ({
    client_id: 'c1',
    product_id: 'p1',
    client_code: 'MGR',
    client_name: 'Meridian',
    product_code: 'FS',
    product_name: 'Full search',
    client_file_number: null,
    property_street: '12 main st',
    property_city: 'Johnstown',
    property_state: 'PA',
    received_at: '2026-10-14T13:00:00Z',
    ...over,
  }) as WireOrder

const started = Date.parse('2026-10-14T13:00:00Z')

describe('finding an order a timed-out create may have made', () => {
  it('searches by the client file number when there is one, else the street', () => {
    expect(searchTermFor(body({ client_file_number: ' F-1 ' }))).toBe('F-1')
    expect(searchTermFor(body())).toBe('12 Main St')
  })

  it('matches on the client file number', () => {
    const b = body({ client_file_number: 'F-1' })
    expect(madeByAttempt(order({ client_file_number: 'f-1' }), b, started)).toBe(true)
    expect(madeByAttempt(order({ client_file_number: 'F-2' }), b, started)).toBe(false)
  })

  it('matches on the address when there is no file number', () => {
    expect(madeByAttempt(order(), body(), started)).toBe(true)
    expect(madeByAttempt(order({ property_city: 'Elsewhere' }), body(), started)).toBe(false)
  })

  it('does not take another client, another product or an older order for the attempt', () => {
    expect(madeByAttempt(order({ client_id: 'c2' }), body(), started)).toBe(false)
    expect(madeByAttempt(order({ product_id: 'p2' }), body(), started)).toBe(false)
    expect(madeByAttempt(order({ received_at: '2026-10-13T09:00:00Z' }), body(), started)).toBe(false)
  })

  it('keys one attempt the same however the form is typed', () => {
    expect(attemptKey(body({ property_street: ' 12 MAIN st ' }))).toBe(attemptKey(body()))
    expect(attemptKey(body({ tier: 'rush' }))).not.toBe(attemptKey(body()))
  })

  it('treats a lost answer as unsure and a refusal as final', () => {
    expect(ambiguousFailure({ kind: 'timeout', status: 0 })).toBe(true)
    expect(ambiguousFailure({ kind: 'network', status: 0 })).toBe(true)
    expect(ambiguousFailure({ kind: 'server', status: 502 })).toBe(true)
    expect(ambiguousFailure({ kind: 'validation', status: 422 })).toBe(false)
    expect(ambiguousFailure({ kind: 'forbidden', status: 403 })).toBe(false)
  })
})
