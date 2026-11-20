import { useEffect, useMemo } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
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
  cancelOrder,
  createOrder,
  fetchOrder,
  fetchOrdersMatching,
  moveOrder,
  pauseWork,
  reopenOrder,
  startWork,
  type MoveRating,
  type NewOrderBody,
  type WireOrder,
} from './orders.api'
import { failureOf, type Failure } from './orderMoves'
import { historyFrom, orderFrom, type HistoryLine, type Lookups } from './orders.map'
import { holdServerOrders, leaveServerOrders, setServerOrders, whenOrderHeld, type OrderCaps } from './orderBook'
import { ambiguousFailure, attemptKey, madeByAttempt, searchTermFor } from './createLookup'
import { wallNow } from '@/shared/lib/clock'
import { statusCode } from '@/domain/clients/clients.map'
import type { WaitingOn } from '@/data/workflow'

const KEY = ['orders']

const unsure = new Map<string, number>()

async function findMade(body: NewOrderBody, startedAt: number): Promise<WireOrder | undefined> {
  const rows = await fetchOrdersMatching(searchTermFor(body), body.client_id)
  return rows.find((w) => madeByAttempt(w, body, startedAt))
}

export async function waitForOrder(number: string): Promise<boolean> {
  return whenOrderHeld(number, 4000)
}

export const orderQueue = createWriteQueue()

const queue = orderQueue

export const useOrderWritesPending = queue.usePending

const capsOf = (held: readonly string[]): OrderCaps => ({
  view: held.includes('orders.view'),
  create: held.includes('orders.create'),
  move: held.includes('orders.move'),
  moveOwn: held.includes('orders.move.own'),
  cancel: held.includes('orders.cancel'),
  reopen: held.includes('orders.reopen'),
})

export function useOrderLookups(): Lookups {
  const clients = useClients()
  const book = useBook()
  const { counties } = useCoverage()
  const statuses = useStatuses()
  return useMemo<Lookups>(
    () => ({
      clients: new Map(clients.flatMap((c) => (c.id ? [[c.id, c.n] as const] : []))),
      products: new Map(book.products.map((p) => [p.id, p.code])),
      counties: new Map(counties.flatMap((c) => (c.id ? [[c.id, c.n] as const] : []))),
      statuses: (key) => statusName(key, statuses),
    }),
    [clients, book.products, counties, statuses],
  )
}

export function useOrderByNumber(number: string, missing: boolean): { loading: boolean } {
  const { account, authState } = useSession()
  const look = useOrderLookups()
  const on = missing && account !== null && authState === 'authenticated' && number !== ''
  const q = useQuery({
    queryKey: ['order-by-number', account?.account_id, account?.tenant_id, number],
    queryFn: async () => (await fetchOrdersMatching(number)).find((w) => w.number === number) ?? null,
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })
  const found = q.data
  useEffect(() => {
    if (found) holdServerOrders([orderFrom(found, look)])
  }, [found, look])
  return { loading: on && q.isPending }
}

export function useOrdersByNumber(numbers: readonly string[]): { loading: boolean } {
  const { account, authState } = useSession()
  const look = useOrderLookups()
  const on = account !== null && authState === 'authenticated'
  const reads = useQueries({
    queries: numbers.map((number) => ({
      queryKey: ['order-by-number', account?.account_id, account?.tenant_id, number],
      queryFn: async () => (await fetchOrdersMatching(number)).find((w) => w.number === number) ?? null,
      enabled: on,
      retry: false,
      staleTime: 30_000,
    })),
  })
  const got = reads.map((r) => r.data?.number ?? '').join('|')
  useEffect(() => {
    const found = reads.flatMap((r) => (r.data ? [orderFrom(r.data, look)] : []))
    if (found.length) holdServerOrders(found)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `reads` is rebuilt each render; `got` names what arrived
  }, [got, look])
  return { loading: reads.some((r) => r.isPending && r.fetchStatus !== 'idle') }
}

export function useOrdersServer(): void {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated'
  const caps = capsOf(account?.capabilities ?? [])

  useEffect(() => {
    if (on) setServerOrders(caps)
    else leaveServerOrders()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, caps.view, caps.create, caps.move, caps.moveOwn, caps.cancel, caps.reopen])
}

export function useOrderDetail(uuid: string | undefined, poll = true): { history: HistoryLine[] | null; failed: boolean } {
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
    refetchInterval: poll ? 60_000 : false,
  })
  const look = useOrderLookups()
  const fresh = detail.data
  useEffect(() => {
    if (fresh) holdServerOrders([orderFrom(fresh, look)])
  }, [fresh, look])
  const history = useMemo(
    () =>
      detail.data
        ? historyFrom(detail.data.activity, { statuses: (k) => statusName(k, statuses) }, (id) => (!id ? 'system' : accountName(id, staff, { accountId: account?.account_id, name: account?.name })))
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
  const look = useOrderLookups()
  const keep = <T extends WireOrder>(w: T): T => {
    if (Array.isArray(w.stages)) holdServerOrders([orderFrom(w, look)])
    return w
  }
  const refetch = async () => {
    await queryClient.invalidateQueries({ queryKey: KEY })
    await queryClient.invalidateQueries({ queryKey: ['order'] })
    await queryClient.invalidateQueries({ queryKey: ['order-by-number'] })
    void queryClient.invalidateQueries({ queryKey: ['reports'] })
    void queryClient.invalidateQueries({ queryKey: ['quality'] })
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
        const key = attemptKey(body)
        const earlier = unsure.get(key)
        if (earlier !== undefined) {
          const already = await findMade(body, earlier)
          if (already) {
            unsure.delete(key)
            keep(already)
            return { number: already.number, due: already.due_at }
          }
        }
        const startedAt = wallNow().getTime()
        try {
          const made = keep(await createOrder(body))
          unsure.delete(key)
          return { number: made.number, due: made.due_at }
        } catch (e) {
          if (!(e instanceof AppError) || !ambiguousFailure(e)) {
            unsure.delete(key)
            throw e
          }
          unsure.set(key, earlier ?? startedAt)
          const landed = await findMade(body, earlier ?? startedAt).catch(() => null)
          if (landed) {
            keep(landed)
            unsure.delete(key)
            return { number: landed.number, due: landed.due_at }
          }
          throw new AppError(e.kind, 'The server did not confirm the order. Nothing is lost: pressing Create order again first looks for it, so it is not placed twice.', e.status, { ...(e.code ? { code: e.code } : {}) })
        }
      }),
    move: (o: Order, to: string, reason: string, note: string, delivery = '', waitingOn?: WaitingOn, rating?: MoveRating) =>
      attempt(o.id, async () => {
        const srv = o.srv
        if (!srv) throw new AppError('server', 'That order is not on the server.')
        await moveOrder(srv.uuid, {
          expected_status: srv.code,
          lock_version: srv.version,
          to: statusCode(to),
          ...(reason.trim() ? { reason: reason.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(delivery ? { delivery_method: delivery } : {}),
          ...(waitingOn ? { waiting_on: waitingOn } : {}),
          ...(rating ? { rating } : {}),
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
    start: (o: Order, stage: string) =>
      attempt(o.id, async () => {
        if (!o.srv) throw new AppError('server', 'That order is not on the server.')
        await startWork(o.srv.uuid, stage)
        return {}
      }),
    pause: (o: Order, stage: string) =>
      attempt(o.id, async () => {
        if (!o.srv) throw new AppError('server', 'That order is not on the server.')
        await pauseWork(o.srv.uuid, stage)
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
