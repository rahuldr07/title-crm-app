import { useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { useClients } from '@/domain/company/clients'
import { useBook } from '@/domain/clients/clientBook'
import { useCoverage } from '@/domain/counties/counties'
import { useStatuses, statusName } from '@/domain/company/statuses'
import { accountName } from '@/domain/people/accountName'
import { useStaff } from '@/domain/people/roster'
import type { Order } from '@/data/types'
import {
  MAX_PAGES,
  PAGE,
  cancelOrder,
  createOrder,
  fetchOrder,
  fetchOrderPage,
  moveOrder,
  reopenOrder,
  type NewOrderBody,
  type OrderCursor,
  type WireOrder,
} from './orders.api'
import { failureOf, type Failure } from './orderMoves'
import { historyFrom, orderFrom, type HistoryLine, type Lookups } from './orders.map'
import { leaveServerOrders, setServerOrders, type OrderCaps } from './orderBook'
import { statusCode } from '@/domain/clients/clients.map'

const KEY = ['orders']

const queue = createWriteQueue()

export const useOrderWritesPending = queue.usePending

const capsOf = (held: readonly string[]): OrderCaps => ({
  view: held.includes('orders.view'),
  create: held.includes('orders.create'),
  move: held.includes('orders.move'),
  cancel: held.includes('orders.cancel'),
  reopen: held.includes('orders.reopen'),
})

interface Loaded {
  orders: WireOrder[]
  truncated: boolean
}

async function readAllOrders(): Promise<Loaded> {
  const orders: WireOrder[] = []
  let cursor: OrderCursor | undefined
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const rows = await fetchOrderPage(cursor)
    orders.push(...rows)
    const last = rows[rows.length - 1]
    if (rows.length < PAGE || !last) return { orders, truncated: false }
    cursor = { before_received_at: last.received_at, before_id: last.id }
  }
  return { orders, truncated: true }
}

export function useOrdersServer(): void {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated'
  const caps = capsOf(account?.capabilities ?? [])
  const clients = useClients()
  const book = useBook()
  const { counties } = useCoverage()
  const statuses = useStatuses()

  const read = useQuery({
    queryKey: [...KEY, account?.account_id, account?.tenant_id, caps.view],
    queryFn: readAllOrders,
    enabled: on && caps.view,
    retry: false,
    staleTime: 30_000,
  })

  const look = useMemo<Lookups>(
    () => ({
      clients: new Map(clients.flatMap((c) => (c.id ? [[c.id, c.n] as const] : []))),
      products: new Map(book.products.map((p) => [p.id, p.code])),
      counties: new Map(counties.flatMap((c) => (c.id ? [[c.id, c.n] as const] : []))),
      statuses: (key) => statusName(key, statuses),
    }),
    [clients, book.products, counties, statuses],
  )

  const { data, error } = read
  useEffect(() => {
    if (!on) leaveServerOrders()
    else if (!caps.view) setServerOrders({ orders: null, unread: false, loading: false, truncated: false, caps })
    else if (data) setServerOrders({ orders: data.orders.map((w) => orderFrom(w, look)), unread: false, loading: false, truncated: data.truncated, caps })
    else if (error) setServerOrders({ orders: null, unread: true, loading: false, truncated: false, caps })
    else setServerOrders({ orders: null, unread: false, loading: true, truncated: false, caps })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, look, caps.view, caps.create, caps.move, caps.cancel, caps.reopen])
}

export function useOrderDetail(uuid: string | undefined): { history: HistoryLine[] | null; failed: boolean } {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && !!uuid
  const statuses = useStatuses()
  const staff = useStaff()
  const detail = useQuery({
    queryKey: ['order', account?.account_id, account?.tenant_id, uuid],
    queryFn: () => fetchOrder(uuid ?? ''),
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })
  const history = useMemo(
    () =>
      detail.data
        ? historyFrom(detail.data.events, { statuses: (k) => statusName(k, statuses) }, (id) => (!id ? 'system' : accountName(id, staff, { accountId: account?.account_id, name: account?.name })))
        : null,
    [detail.data, statuses, account, staff],
  )
  return { history, failed: detail.isError }
}

export interface Outcome {
  failure: Failure | null
  number?: string
  due?: string
}

export function useOrderWrites() {
  const queryClient = useQueryClient()
  const refetch = async () => {
    await queryClient.invalidateQueries({ queryKey: KEY })
    await queryClient.invalidateQueries({ queryKey: ['order'] })
  }

  const attempt = (order: string, work: () => Promise<Partial<Outcome>>): Promise<Outcome> =>
    queue.run(async () => {
      try {
        const done = await work()
        await refetch()
        return { failure: null, ...done }
      } catch (e) {
        const failure = failureOf(e, order)
        if (failure.stale || (e instanceof AppError && e.status === 409)) await refetch()
        return { failure }
      }
    })

  return {
    create: (body: NewOrderBody) =>
      attempt('the new order', async () => {
        const made = await createOrder(body)
        return { number: made.number, due: made.due_at }
      }),
    move: (o: Order, to: string, reason: string, note: string) =>
      attempt(o.id, async () => {
        const srv = o.srv
        if (!srv) throw new AppError('server', 'That order is not on the server.')
        await moveOrder(srv.uuid, {
          expected_status: srv.code,
          lock_version: srv.version,
          to: statusCode(to),
          ...(reason.trim() ? { reason: reason.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        })
        return {}
      }),
    cancel: (o: Order, reason: string, note: string) =>
      attempt(o.id, async () => {
        const srv = o.srv
        if (!srv) throw new AppError('server', 'That order is not on the server.')
        await cancelOrder(srv.uuid, {
          expected_status: srv.code,
          lock_version: srv.version,
          reason: reason.trim(),
          ...(note.trim() ? { note: note.trim() } : {}),
        })
        return {}
      }),
    reopen: (o: Order, reason: string, to: string, note: string) =>
      attempt(o.id, async () => {
        const srv = o.srv
        if (!srv) throw new AppError('server', 'That order is not on the server.')
        await reopenOrder(srv.uuid, {
          expected_status: srv.code,
          lock_version: srv.version,
          reason: reason.trim(),
          ...(to ? { to: statusCode(to) } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        })
        return {}
      }),
  }
}
