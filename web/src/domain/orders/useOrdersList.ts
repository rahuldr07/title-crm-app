import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query'
import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useCoverage } from '@/domain/counties/counties'
import { holdServerOrders, useOrderBook } from '@/domain/orders/orderBook'
import { fetchOrder } from '@/domain/orders/orders.api'
import { orderFrom } from '@/domain/orders/orders.map'
import { ordersSeenBy, orderById, useOrders } from '@/domain/orders/orders'
import { orderViewer } from '@/domain/orders/ordersFilter'
import { countsFrom, fetchList, fetchNeighbours, listParams, type FacetNames } from '@/domain/orders/ordersList.api'
import { searchOf, seedList, seedNeighbours, type OrderCounts, type OrderNeighbours, type OrdersQuery, type SeedContext } from '@/domain/orders/ordersQuery'
import { useOrderLookups } from '@/domain/orders/useOrdersServer'
import { whoName } from '@/domain/people/roster'
import { now } from '@/shared/lib/clock'
import { orderSignals } from './orderSignals'

export interface OrdersList {
  rows: Order[]
  total: number
  base: number
  counts: OrderCounts | null
  loading: boolean
  fetching: boolean
  failed: boolean
  retry: () => void
  more: (() => void) | undefined
}

interface Start {
  after: string | null
  offset: number
  first: boolean
}

const START = (offset: number): Start => ({ after: null, offset, first: true })

const keyOf = (q: OrdersQuery): string => JSON.stringify([q.view, { ...q.filters, query: searchOf(q.filters) ?? '' }, q.sort, q.dir, q.limit])

const STALE_MS = 15_000

const KEEP_MS = 600_000

const POLL_MS = 60_000

function useNames(): FacetNames {
  const look = useOrderLookups()
  const { counties } = useCoverage()
  return useMemo(() => ({ client: look.clients, product: look.products, county: new Map(counties.flatMap((c) => (c.id ? [[c.id, `${c.n}, ${c.st}`] as const] : []))) }), [look, counties])
}

function useOnServer(): boolean {
  const { account, authState } = useSession()
  return account !== null && authState === 'authenticated'
}

function useSeedContext(): { scope: Order[]; ctx: SeedContext } {
  const { me, can } = useSession()
  const orders = useOrders()
  const scope = useMemo(() => ordersSeenBy(me, orders), [me, orders])
  const ctx = useMemo<SeedContext>(() => ({ viewer: orderViewer(me, can('all')), at: now(), signals: orderSignals, nameOf: whoName }), [me, can])
  return { scope, ctx }
}

export function useOrdersList(query: OrdersQuery, x: { queue: boolean; grows: boolean; filtered: boolean; skip?: boolean }): OrdersList {
  const { account } = useSession()
  const book = useOrderBook()
  const look = useOrderLookups()
  const names = useNames()
  const server = useOnServer()
  const on = server && !x.skip && !!account?.capabilities.includes('orders.view')
  const who = [account?.account_id, account?.tenant_id]
  const key = keyOf(query)
  const wire0 = listParams({ ...query, after: null, counts: query.counts }, names).toString()

  const read = useInfiniteQuery({
    queryKey: ['orders', 'list', ...who, wire0, x.queue, x.grows],
    queryFn: ({ pageParam }) => fetchList(listParams({ ...query, after: pageParam.after, offset: pageParam.offset, counts: pageParam.first && query.counts }, names)),
    initialPageParam: START(query.offset),
    getNextPageParam: (last, all): Start | undefined => {
      if (!x.grows) return undefined
      const loaded = all.reduce((n, p) => n + p.rows.length, 0)
      if (x.queue) return last.next ? { after: last.next, offset: 0, first: false } : undefined
      return query.offset + loaded < last.total ? { after: null, offset: query.offset + loaded, first: false } : undefined
    },
    enabled: on,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: STALE_MS,
    gcTime: KEEP_MS,
    refetchInterval: POLL_MS,
  })

  const base = useQuery({
    queryKey: ['orders', 'base', ...who, query.view],
    queryFn: () => fetchList(listParams({ ...query, filters: {}, offset: 0, after: null, limit: 1, counts: false }, names)),
    enabled: on && x.filtered,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: STALE_MS,
  })

  const pages = read.data?.pages
  const wire = useMemo(() => pages?.flatMap((p) => p.rows) ?? [], [pages])
  const served = useMemo(() => [...new Map(wire.map((w) => [w.number, orderFrom(w, look)])).values()], [wire, look])
  useEffect(() => {
    if (served.length && book.server) holdServerOrders(served)
  }, [served, book.server])

  const firstPage = pages?.[0]
  const counts = useMemo(() => (firstPage?.counts ? countsFrom(firstPage.counts, names) : null), [firstPage, names])
  const { scope, ctx } = useSeedContext()
  const [grown, setGrown] = useState({ key, n: 1 })
  const windows = grown.key === key ? grown.n : 1
  const seeded = useMemo(() => (on || x.skip ? null : seedList(scope, { ...query, limit: query.limit * (x.grows ? windows : 1) }, ctx)), [on, scope, query, ctx, x.grows, x.skip, windows])
  const seedBase = useMemo(() => (on || !x.filtered ? null : seedList(scope, { ...query, filters: {}, offset: 0, limit: 1, counts: false }, ctx).total), [on, scope, query, ctx, x.filtered])

  if (!on) {
    const result = seeded ?? { rows: [], total: 0, counts: null, next: null }
    return {
      rows: result.rows,
      total: result.total,
      base: seedBase ?? result.total,
      counts: result.counts,
      loading: false,
      fetching: false,
      failed: false,
      retry: () => undefined,
      more: x.grows && result.next ? () => setGrown({ key, n: windows + 1 }) : undefined,
    }
  }

  const last = pages?.[pages.length - 1]
  return {
    rows: served,
    total: last?.total ?? 0,
    base: x.filtered ? (base.data?.total ?? last?.total ?? 0) : (last?.total ?? 0),
    counts,
    loading: read.isPending,
    fetching: read.isFetching,
    failed: read.isError,
    retry: () => void read.refetch(),
    more: x.grows && read.hasNextPage ? () => { if (!read.isFetchingNextPage) void read.fetchNextPage() } : undefined,
  }
}

interface Near extends OrderNeighbours {
  ids: string[]
}

export function useNeighbours(query: OrdersQuery | undefined, number: string): OrderNeighbours | undefined {
  const { account } = useSession()
  const server = useOnServer()
  const look = useOrderLookups()
  const names = useNames()
  const { scope, ctx } = useSeedContext()
  const uuid = orderById(number)?.srv?.uuid
  const on = server && !!query && !!uuid
  const params = query ? listParams(query, names, false).toString() : ''
  const read = useQuery({
    queryKey: ['orders', 'neighbours', account?.account_id, account?.tenant_id, uuid, params],
    queryFn: async (): Promise<Near> => {
      const w = await fetchNeighbours(uuid ?? '', new URLSearchParams(params))
      return { prev: w.prev?.number, next: w.next?.number, at: w.position === null ? -1 : w.position - 1, of: w.total, ids: [w.prev?.id, w.next?.id].flatMap((id) => id ?? []) }
    },
    enabled: on,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: STALE_MS,
  })
  const near = useQueries({
    queries: (read.data?.ids ?? []).map((id) => ({
      queryKey: ['order', account?.account_id, account?.tenant_id, id],
      queryFn: () => fetchOrder(id),
      retry: false,
      staleTime: 30_000,
    })),
  })
  const got = near.map((r) => r.data?.number ?? '').join('|')
  useEffect(() => {
    const found = near.flatMap((r) => (r.data ? [orderFrom(r.data, look)] : []))
    if (found.length) holdServerOrders(found)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `near` is rebuilt each render; `got` names what arrived
  }, [got, look])
  const seeded = useMemo(() => (!server && query ? seedNeighbours(scope, query, number, ctx) : undefined), [server, query, scope, number, ctx])
  return server ? read.data : seeded
}
