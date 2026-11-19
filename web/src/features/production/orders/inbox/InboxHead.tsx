import { useMemo, type ReactNode } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { ordersFor, useOrders } from '@/domain/orders/orders'
import { useOrderBook } from '@/domain/orders/orderBook'
import { matchesFilters, matchesPill, orderViewer, pillsFor } from '@/domain/orders/ordersFilter'
import { useGo } from '@/shared/hooks/useGo'
import { now } from '@/shared/lib/clock'
import { Btn } from '@/shared/ui/Button'
import type { RowAction } from '@/shared/ui/RowActions'
import { savedViews, useTablePrefs } from '@/shared/ui/tablePrefs'
import { orderSignals } from '@/features/production/orders/orderRows'
import { OrdersHead, SAVED } from '@/features/production/orders/OrdersHead'
import { filtersOf, lastOrdersView } from '@/features/production/orders/ordersView'

export function InboxHead({ count, sub, more }: { count: number; sub: ReactNode; more?: RowAction[] }) {
  const { me, can } = useSession()
  const book = useOrderBook()
  const navigate = useGo()
  useTablePrefs()
  const orders = useOrders()
  const view = lastOrdersView()
  const pills = useMemo(() => {
    const viewer = orderViewer(me, true)
    const at = now()
    const filters = filtersOf(view, view.q ?? '')
    const scope = ordersFor(me, orders).filter((o) => matchesFilters(o, filters, viewer, at, orderSignals))
    return pillsFor(viewer).map((p) => ({ ...p, count: scope.filter((o) => matchesPill(o, p.key, viewer, at)).length }))
  }, [me, orders, view])
  const saved = savedViews(me.id)
  return (
    <OrdersHead
      views={[...pills, ...saved.map((v) => ({ key: `${SAVED}${v.name}`, label: v.name }))]}
      active="inbox"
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
