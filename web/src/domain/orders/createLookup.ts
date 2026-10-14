import type { NewOrderBody, WireOrder } from './orders.api'

export const ATTEMPT_SLACK_MS = 120_000

export const searchTermFor = (body: NewOrderBody): string => body.client_file_number?.trim() || body.property_street.trim()

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

export function madeByAttempt(order: WireOrder, body: NewOrderBody, startedAt: number): boolean {
  if (order.client_id !== body.client_id || order.product_id !== body.product_id) return false
  if (Date.parse(order.received_at) < startedAt - ATTEMPT_SLACK_MS) return false
  if (body.client_file_number?.trim()) return same(order.client_file_number ?? '', body.client_file_number)
  return same(order.property_street, body.property_street) && same(order.property_city, body.property_city) && order.property_state === body.property_state
}

export const attemptKey = (body: NewOrderBody): string =>
  JSON.stringify([body.client_id, body.product_id, body.tier, body.county_id ?? '', body.client_file_number?.trim() ?? '', body.property_street.trim().toLowerCase(), body.property_city.trim().toLowerCase(), body.property_state])

export const ambiguousFailure = (e: { kind: string; status: number }): boolean =>
  e.kind === 'network' || e.kind === 'timeout' || e.status >= 500
