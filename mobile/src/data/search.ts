import * as biz from './business'
import * as roster from './roster'
import type { Order, SearchResult } from './types'

const CAP = 8

const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean)

const fits = (terms: string[], ...fields: (string | null | undefined)[]) => {
  const hay = fields.filter(Boolean).join(' ').toLowerCase()
  return terms.every((t) => hay.includes(t))
}

const hits = <T,>(rows: T[]) => ({ total: rows.length, hits: rows.slice(0, CAP) })

export function searchDemo(q: string, orders: Order[], caps: string[]): SearchResult {
  const terms = words(q)
  const has = (k: string) => caps.includes(k)
  const orderHits = orders
    .filter((o) => fits(terms, o.number, o.property_street, o.property_city, o.property_state, o.client_name, o.client_file_number, o.parcel_number, o.holder_name, o.county_id))
    .map((o) => ({
      id: o.id,
      number: o.number,
      street: o.property_street,
      city: o.property_city,
      state: o.property_state,
      client_name: o.client_name,
      status_code: o.status,
      holder_name: o.holder_name ?? null,
      due_at: o.due_at,
      delivered_at: o.delivered_at ?? null,
      tier: o.tier,
      standing: o.standing ?? null,
      county_id: null,
      strength: 1,
      why: [],
    }))
  const people = roster.SEEDS.filter((s) => fits(terms, s.name, s.code, s.role)).map((s) => ({
    id: roster.staffOf(s.key),
    name: s.name,
    departments: s.dept.map((d) => roster.DEPARTMENTS.find((x) => x.code === d)?.name ?? d),
    on_leave_today: s.today === 'leave',
    account_id: roster.accountOf(s.key),
  }))
  const clients = biz.clients.filter((c) => fits(terms, c.name, c.code)).map((c) => ({ id: c.id, name: c.name, code: c.code, active: c.active }))
  const counties = biz.counties.filter((c) => fits(terms, c.name, c.state, `${c.name} ${c.state}`)).map((c) => ({ id: c.id, name: c.name, state: c.state }))
  const invoices = biz.invoices
    .filter((i) => fits(terms, i.number, i.client_name, i.period_month))
    .map((i) => ({ id: i.id, number: i.number, client_name: i.client_name, period_month: i.period_month, status: i.status, total: i.total }))
  return {
    orders: hits(orderHits),
    people: has('people.view') ? hits(people) : null,
    clients: has('clients.view') ? hits(clients) : null,
    prospects: null,
    counties: hits(counties),
    invoices: has('invoices.view') ? hits(invoices) : null,
    holder: null,
    corrected: [],
  }
}
