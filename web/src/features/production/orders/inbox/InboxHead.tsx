import { useMemo, type ReactNode } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useOrderBook } from '@/domain/orders/orderBook'
import { orderViewer, pillsFor } from '@/domain/orders/ordersFilter'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import type { RowAction } from '@/shared/ui/RowActions'
import { savedViews, useTablePrefs } from '@/shared/ui/tablePrefs'
import { NEEDS, OrdersHead, SAVED } from '@/features/production/orders/OrdersHead'
import { lastOrdersView, queryOf } from '@/features/production/orders/ordersView'
import { useOrdersList } from '@/domain/orders/useOrdersList'

export function InboxHead({ count, sub, more }: { count: number; sub: ReactNode; more?: RowAction[] }) {
  const { me, can } = useSession()
  const book = useOrderBook()
  const navigate = useGo()
  useTablePrefs()
  const view = lastOrdersView()
  const pills = useMemo(() => pillsFor(orderViewer(me, true)), [me])
  const counts = useOrdersList(useMemo(() => queryOf(view, pills[0]!.key, 1, 0), [view, pills]), { queue: true, grows: false, filtered: false }).counts
  const tabs = pills.map((p) => ({ ...p, count: counts?.view[p.key] ?? 0 }))
  const saved = savedViews(me.id)
  return (
    <OrdersHead
      views={[...tabs, ...saved.map((v) => ({ key: `${SAVED}${v.name}`, label: v.name }))]}
      active="inbox"
      needs={NEEDS}
      onPick={(key) => {
        const s = saved.find((v) => `${SAVED}${v.name}` === key)
        if (key !== 'inbox') navigate({ to: '/orders', search: s ? s.search : { ...view, pill: key === pills[0]?.key ? undefined : key, p: undefined } })
      }}
      sub={sub}
      inbox={count}
      actions={can('all') && (!book.server || book.caps.create) ? <Btn onClick={() => navigate({ to: '/orders/new' })}>＋ New order</Btn> : undefined}
      {...(more ? { more } : {})}
    />
  )
}
