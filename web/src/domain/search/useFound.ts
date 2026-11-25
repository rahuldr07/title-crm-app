import { useCallback, useMemo } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { statusKey } from '@/domain/clients/clients.map'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { MIN_SEARCH } from '@/domain/orders/ordersQuery'
import { now } from '@/shared/lib/clock'
import { totalOf, type Found, type SeedScope } from './search'
import { fetchSearch, foundOf, searchParams } from './search.api'
import { seedSearch } from './seedSearch'
import type { Chip, Reading } from './searchWords'

const READ = { retry: false, staleTime: 30_000 }

function useAsk(): { server: boolean; key: (r: Reading) => unknown[]; of: (wire: Parameters<typeof foundOf>[0]) => Found } {
  const { account, authState, can } = useSession()
  const statuses = useStatuses()
  const pricing = can('pricing')
  const of = useCallback((wire: Parameters<typeof foundOf>[0]) => foundOf(wire, { stage: (code) => statusName(statusKey(code), statuses), pricing }), [statuses, pricing])
  return {
    server: account !== null && authState === 'authenticated',
    key: (r) => ['search', account?.account_id, account?.tenant_id, searchParams(r).toString()],
    of,
  }
}

export function useFound(r: Reading, scope: SeedScope, on = true): { found: Found | null; pending: boolean; offline: boolean } {
  const ask = useAsk()
  const { me } = useSession()
  const enabled = on && ask.server && r.q.length >= MIN_SEARCH
  const read = useQuery({ queryKey: ask.key(r), queryFn: () => fetchSearch(searchParams(r)), select: ask.of, enabled, ...READ })
  const seeded = on && !ask.server && !!me && r.q.length >= MIN_SEARCH
  const key = searchParams(r).toString()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `r` is rebuilt each render; its request is what the answer depends on
  const own = useMemo(() => (seeded && me ? seedSearch(r, me, now(), scope) : null), [seeded, me, key, scope])
  return { found: enabled ? (read.data ?? null) : own, pending: enabled && read.isFetching, offline: ask.server && r.q.length >= MIN_SEARCH && (navigator.onLine === false || read.isError) }
}

export function useFoundWithout(variants: readonly { chip: Chip; read: Reading }[], scope: SeedScope, on: boolean): { chip: Chip; total: number }[] {
  const ask = useAsk()
  const { me } = useSession()
  const totals = useQueries({
    queries: variants.map((v) => ({ queryKey: ask.key(v.read), queryFn: () => fetchSearch(searchParams(v.read)), select: (w: Parameters<typeof ask.of>[0]) => totalOf(ask.of(w)), enabled: on && ask.server && v.read.q.length >= MIN_SEARCH, ...READ })),
  })
  const texts = variants.map((v) => searchParams(v.read).toString()).join('\n')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `variants` is rebuilt each render; their texts are what the totals depend on
  const own = useMemo(() => variants.map((v) => (on && !ask.server && me && v.read.q.length >= MIN_SEARCH ? totalOf(seedSearch(v.read, me, now(), scope)) : 0)), [on, ask.server, me, texts, scope])
  return variants.map((v, i) => ({ chip: v.chip, total: totals[i]?.data ?? own[i] ?? 0 }))
}
