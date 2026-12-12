import type { SlaRule } from '@/data/budget'
import type { Client, Product } from '@/data/types'
import type { StatusRow } from '@/domain/company/companyStore'
import type { WireClient, WireProduct, WirePromise, WireStatus } from './clients.api'

export const PER_ORDER = 'Per order'
const DEFAULT_TERMS = 'Net 30'
const ANY_CLIENT = '—  (default)'
const ANY_PRODUCT = 'Any'
const ANY_CLIENT_FOR_PRODUCT = '—  (any client)'

const FALLBACK_COLOUR = '#6366F1'

const SEED_KEY: Record<string, string> = {
  search_qc: 'sq',
  typing_qc: 'tqc',
  doc_req: 'docreq',
  fee_approval: 'fee',
  eff_date: 'eff',
  clarification: 'clar',
  canceled: 'canc',
}

export const statusKey = (code: string): string => SEED_KEY[code] ?? code

const SEED_CODE = Object.fromEntries(Object.entries(SEED_KEY).map(([code, key]) => [key, code]))

export const statusCode = (key: string): string => SEED_CODE[key] ?? key

export function clientFrom(w: WireClient): Client {
  return {
    id: w.id,
    n: w.name,
    dn: w.code,
    e: '',
    p: '',
    terms: w.invoices_every_order ? PER_ORDER : DEFAULT_TERMS,
    active: w.active,
    intakeAutomatic: w.intake_automatic ?? false,
    priorityDivisor: w.priority_divisor,
    rushDivisor: w.rush_divisor,
    rushMinimumHours: w.rush_minimum_hours,
  }
}

export const productFrom = (w: WireProduct): Product => ({ id: w.code, n: w.name, fee: 0, h: 0 })

const rank = (r: WirePromise): number => (r.client_id ? 0 : r.product_id ? 1 : 2)

export function rulesFrom(
  rules: readonly WirePromise[],
  clients: readonly WireClient[],
  products: readonly WireProduct[],
): SlaRule[] {
  const name = new Map(clients.map((c) => [c.id, c.name]))
  const code = new Map(products.map((p) => [p.id, p.code]))
  return rules
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
    .map(({ r }) => ({
      id: r.id,
      cl: r.client_id ? (name.get(r.client_id) ?? r.client_id) : r.product_id ? ANY_CLIENT_FOR_PRODUCT : ANY_CLIENT,
      pr: r.product_id ? (code.get(r.product_id) ?? r.product_id) : ANY_PRODUCT,
      h: r.promise_hours,
    }))
}

export function statusRowsFrom(statuses: readonly WireStatus[], held: readonly StatusRow[]): StatusRow[] {
  return [...statuses]
    .sort((a, b) => a.position - b.position)
    .map((s) => {
      const key = statusKey(s.code)
      return [key, [s.name, held.find(([k]) => k === key)?.[1][1] ?? FALLBACK_COLOUR]]
    })
}

export function statusDetailFrom(statuses: readonly WireStatus[]): Record<string, WireStatus> {
  return Object.fromEntries(statuses.map((s) => [statusKey(s.code), s]))
}

const AMOUNT = /^(0|[1-9]\d{0,11})(?:\.(\d{1,2}))?$/

export function amountOf(typed: string): string | null {
  const m = AMOUNT.exec(typed.trim())
  if (!m) return null
  return `${m[1]}.${(m[2] ?? '').padEnd(2, '0')}`
}

export function usd(amount: string): string {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim())
  if (!m) return amount
  const whole = BigInt(m[2] ?? '0').toLocaleString('en-US')
  const sign = m[1] ? '\u2212' : ''
  return `${sign}$${whole}.${(m[3] ?? '').padEnd(2, '0')}`
}
