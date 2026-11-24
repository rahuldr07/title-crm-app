import { z } from 'zod/mini'
import { usd } from '@/domain/clients/clients.map'
import { http } from '@/shared/lib/http/client'
import { MONTHS, parseIso } from '@/shared/lib/format'
import { istDay } from '@/shared/lib/ist'
import type { Reading } from './searchWords'
import { WHY_LABEL, type Found, type FoundItem, type OrderFound } from './search'

const Hits = <T extends z.ZodMiniType>(hit: T) => z.nullable(z.object({ total: z.number(), hits: z.array(hit) }))

const OrderHit = z.object({
  id: z.string(),
  number: z.string(),
  street: z.string(),
  city: z.string(),
  client_name: z.string(),
  status_code: z.string(),
  holder_name: z.nullable(z.string()),
  due_at: z.string(),
  delivered_at: z.nullable(z.string()),
  tier: z.string(),
  standing: z.nullable(z.string()),
  county_id: z.nullable(z.string()),
  strength: z.number(),
  why: z.array(z.object({ field: z.string(), value: z.string() })),
})

const SearchOut = z.object({
  orders: Hits(OrderHit),
  people: Hits(z.object({ id: z.string(), name: z.string(), departments: z.array(z.string()), on_leave_today: z.nullable(z.boolean()) })),
  clients: Hits(z.object({ id: z.string(), name: z.string(), code: z.string(), active: z.boolean() })),
  prospects: Hits(z.object({ id: z.string(), company_name: z.string(), contact: z.nullable(z.string()), status: z.string() })),
  counties: Hits(z.object({ id: z.string(), name: z.string(), state: z.string() })),
  invoices: Hits(z.object({ id: z.string(), number: z.nullable(z.string()), client_name: z.string(), period_month: z.nullable(z.string()), status: z.string(), total: z.string() })),
  holder: z.nullable(z.object({ id: z.string(), name: z.string() })),
  corrected: z.array(z.object({ typed: z.string(), read: z.string() })),
})

type Wire = z.infer<typeof SearchOut>

export interface Names {
  stage: (code: string) => string
  today: string
}

const IDENTIFIERS = new Set(['number', 'parcel', 'client_file_number'])

export function searchParams(r: Reading): URLSearchParams {
  const p = new URLSearchParams({ q: r.q })
  if (r.rest !== r.q) p.set('rest', r.rest)
  const f = r.filters
  if (f.rush) p.set('rush', 'true')
  for (const key of ['due', 'received', 'with', 'holder'] as const) if (f[key]) p.set(key, f[key])
  for (const code of f.stage ?? []) p.append('stage', code)
  return p
}

export const fetchSearch = (p: URLSearchParams) => http.get(`/search?${p.toString()}`, { schema: SearchOut })

const dayOf = (iso: string): string => {
  const d = parseIso(istDay(new Date(iso)))
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

function pillsOf(h: z.infer<typeof OrderHit>, today: string): OrderFound['pills'] {
  const due = istDay(new Date(h.due_at))
  return [
    ...(h.tier === 'rush' ? [{ text: 'Rush', tone: 'bad' as const }] : []),
    ...(h.standing === 'done' || h.delivered_at ? [{ text: 'Sent', tone: 'ok' as const }] : []),
    ...(h.standing === 'late' ? [{ text: 'Late', tone: 'bad' as const }] : []),
    ...(h.standing === 'done' || h.delivered_at || h.standing === 'canceled' || h.standing === 'late' ? [] : [due === today ? { text: 'Due today', tone: 'warn' as const } : { text: `Due ${dayOf(h.due_at)}` }]),
  ]
}

function orderOf(h: z.infer<typeof OrderHit>, names: Names): OrderFound {
  const address = `/orders/${h.number}`
  return {
    key: address,
    number: h.number,
    uuid: h.id,
    title: `${h.number} · ${h.street}, ${h.city}`,
    sub: [h.client_name, names.stage(h.status_code), h.holder_name?.split(' ')[0]].filter(Boolean).join(' · '),
    why: h.why.filter((w) => w.field !== 'number' && w.field !== 'address' && w.field !== 'client').map((w) => ({ label: WHY_LABEL[w.field] ?? w.field, value: w.value, whole: IDENTIFIERS.has(w.field) })),
    pills: pillsOf(h, names.today),
    strength: h.strength,
    ...(h.county_id ? { countyId: h.county_id } : {}),
    address,
  }
}

const hits = <A, B>(g: { total: number; hits: A[] } | null, of: (a: A) => B): { total: number; hits: B[] } | null => (g ? { total: g.total, hits: g.hits.map(of) } : null)

export function foundOf(w: Wire, names: Names): Found {
  const clients = hits(w.clients, (c): FoundItem => ({ key: `/clients/${c.code}`, label: c.name, hint: 'Client', sub: c.code }))
  const prospects = hits(w.prospects, (p): FoundItem => ({ key: `/clients/prospects/${p.id}`, label: p.company_name, hint: 'Prospect', ...(p.contact ? { sub: p.contact } : {}) }))
  return {
    orders: hits(w.orders, (h) => orderOf(h, names)),
    people: hits(w.people, (p): FoundItem => ({ key: `/people/${p.id}`, label: p.name, hint: 'Person', sub: [...p.departments, ...(p.on_leave_today ? ['On leave today'] : [])].join(' · ') })),
    clients: clients || prospects ? { total: (clients?.total ?? 0) + (prospects?.total ?? 0), hits: [...(clients?.hits ?? []), ...(prospects?.hits ?? [])] } : null,
    counties: hits(w.counties, (c): FoundItem => ({ key: `/counties?c=${c.id}`, label: c.name, hint: 'County', sub: c.state })),
    invoices: hits(w.invoices, (i): FoundItem => ({ key: `/billing/${i.id}`, label: i.number ?? 'Draft invoice', hint: 'Invoice', sub: [i.client_name, i.period_month, i.status, usd(i.total)].filter(Boolean).join(' · ') })),
    holder: w.holder,
    corrected: w.corrected,
  }
}
