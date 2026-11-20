import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchList } from '@/domain/orders/ordersList.api'
import { MIN_SEARCH } from '@/domain/orders/ordersQuery'
import { useDebounced } from '@/shared/hooks/useDebounced'
import type { PaletteGroup } from '@/shared/ui/Palette'

const HITS = 8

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
    {
      heading: 'Orders',
      total,
      items: rows.map((w) => ({ key: `/orders/${w.number}`, label: [w.number, w.product_code, `${w.property_street}, ${w.property_city}`].join(' — '), hint: w.client_name })),
    },
  ]
}
