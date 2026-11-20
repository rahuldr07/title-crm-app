import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'
import { statusCode, statusKey } from '@/domain/clients/clients.map'
import { FACETS, type Facet } from './ordersFilter'
import { OrderRow } from './orders.api'
import { MAX_LIMIT, searchOf, type OrderCounts, type OrdersQuery } from './ordersQuery'

const tally = z._default(z.record(z.string(), z.number()), {})

const Counts = z.object({ view: tally, stage: tally, due: tally, with: tally, client: tally, product: tally, tier: tally, county: tally, state: tally, signal: tally })

const List = z.object({ rows: z.array(OrderRow), total: z.number(), counts: z.nullable(Counts), next: z.nullable(z.string()) })

const Ref = z.nullable(z.object({ id: z.string(), number: z.string() }))

const Neighbours = z.object({ prev: Ref, next: Ref, position: z.nullable(z.number()), total: z.number() })

export type WireList = z.infer<typeof List>

export interface FacetNames {
  client: ReadonlyMap<string, string>
  product: ReadonlyMap<string, string>
  county: ReadonlyMap<string, string>
}

const invert = (m: ReadonlyMap<string, string>): Map<string, string> => new Map([...m].map(([id, name]) => [name, id]))

const MY_WAITING = 'my-waiting'

const wireView = (view: string): string => view.replaceAll('-', '_')

const screenView = (view: string): string => view.replaceAll('_', '-')

function wireValues(facet: Facet, values: readonly string[], names: FacetNames): string[] {
  if (facet === 'stage') return values.map(statusCode)
  if (facet === 'client' || facet === 'product' || facet === 'county') {
    const ids = invert(names[facet])
    return values.map((v) => ids.get(v) ?? v)
  }
  return [...values]
}

export function listParams(q: OrdersQuery, names: FacetNames, paging = true): URLSearchParams {
  const mine = q.view === MY_WAITING
  const p = new URLSearchParams({ view: mine ? 'waiting' : wireView(q.view), sort: q.sort, dir: q.dir })
  const text = searchOf(q.filters)
  if (text) p.set('q', text)
  for (const facet of FACETS) for (const v of wireValues(facet, q.filters[facet] ?? [], names)) if (!mine || facet !== 'with') p.append(facet, v)
  if (mine) p.set('with', 'me')
  if (paging) {
    p.set('limit', String(Math.min(q.limit, MAX_LIMIT)))
    if (q.after !== null) p.set('after', q.after)
    else if (q.offset > 0) p.set('offset', String(q.offset))
    if (!q.counts) p.set('counts', 'false')
  }
  return p
}

function keyed(from: Record<string, number>, name: (key: string) => string | undefined): Record<string, number> {
  return Object.fromEntries(Object.entries(from).flatMap(([k, n]) => { const label = name(k); return label === undefined ? [] : [[label, n]] }))
}

export function countsFrom(w: NonNullable<WireList['counts']>, names: FacetNames): OrderCounts {
  return {
    view: keyed(w.view, screenView),
    stage: keyed(w.stage, statusKey),
    due: w.due,
    with: w.with,
    client: keyed(w.client, (id) => names.client.get(id)),
    product: keyed(w.product, (id) => names.product.get(id)),
    tier: w.tier,
    county: keyed(w.county, (id) => names.county.get(id)),
    state: w.state,
    signal: w.signal,
  }
}

export const fetchList = (p: URLSearchParams) => http.get(`/orders/list?${p.toString()}`, { schema: List })

export const fetchNeighbours = (uuid: string, p: URLSearchParams) => http.get(`/orders/${uuid}/neighbours?${p.toString()}`, { schema: Neighbours })
