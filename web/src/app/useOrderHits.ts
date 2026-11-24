import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchList } from '@/domain/orders/ordersList.api'
import { MIN_SEARCH } from '@/domain/orders/ordersQuery'
import { useDebounced } from '@/shared/hooks/useDebounced'
import type { PaletteGroup } from '@/shared/ui/Palette'
import { dueMeta } from '@/domain/orders/orderState'
import { wallNow } from '@/shared/lib/clock'
import { ORDERS_Q } from './search/localSearch'

const HITS = 8

const withAll = (g: PaletteGroup, query: string): PaletteGroup =>
  g.total > g.items.length
    ? { heading: `${g.heading} · ${g.items.length} of ${g.total}`, total: g.items.length + 1, items: [...g.items, { key: `${ORDERS_Q}${query.trim()}`, label: `See all ${g.total} in Orders`, hint: 'Orders' }] }
    : g

export function useOrderHits(search: string): PaletteGroup[] {
  const { account, authState } = useSession()
  const text = useDebounced(search.trim(), 250)
  const on = account !== null && authState === 'authenticated' && account.capabilities.includes('orders.view') && text.length >= MIN_SEARCH
  const read = useQuery({
    queryKey: ['orders', 'palette', account?.account_id, account?.tenant_id, text],
    queryFn: () => fetchList(new URLSearchParams({ view: 'all', q: text, limit: String(HITS), counts: 'false' })),
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })
  const rows = on ? (read.data?.rows ?? []) : []
  const total = on ? (read.data?.total ?? 0) : 0
  if (!rows.length) return []
  return [
    withAll(
      {
        heading: 'Orders',
        total,
        items: rows.map((w) => {
          const due = dueMeta(new Date(w.due_at), undefined, undefined, wallNow())
          return {
            key: `/orders/${w.number}`,
            label: [w.number, `${w.property_city}, ${w.property_state}`, w.delivered_at ? 'Delivered' : due.late ? `${due.late} late` : `due ${due.rel}`].join(' · '),
            hint: w.client_name,
          }
        }),
      },
      text,
    ),
  ]
}
