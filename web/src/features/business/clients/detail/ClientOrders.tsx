import { useGo } from '@/shared/hooks/useGo'
import { DataTable } from '@/shared/ui/DataTable'
import { Due, Status } from '@/shared/ui/Chip'
import { TZ, fmtDT } from '@/shared/lib/format'
import { PRODUCTS } from '@/data/catalog'
import { useSession } from '@/domain/auth/SessionProvider'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { ordersFor, useOrders } from '@/domain/orders/orders'
import { deliveryOf, isOpen, standingOf } from '@/domain/orders/orderState'

export function ClientOrders({ client }: { client: string }) {
  const go = useGo()
  const { me } = useSession()
  const statuses = useStatuses()
  const mine = ordersFor(me, useOrders()).filter((o) => o.cl === client)
  const open = mine.filter(isOpen).length
  return (
    <DataTable
      mobile="cards"
      noun="orders"
      min={760}
      search={`Search ${client} orders`}
      pills={[
        { key: 'all', label: 'All', count: mine.length },
        { key: 'open', label: 'Being worked', count: open },
        { key: 'done', label: 'Sent', count: mine.length - open },
      ]}
      cols={[
        { l: 'Order', w: 150, card: 'primary' },
        { l: 'Property', w: 260, f: 1.4, card: 'secondary' },
        { l: 'Product', w: 170, hideBelow: 'md', card: 'hide' },
        { l: 'Stage', w: 150, card: 'secondary' },
        { l: `Due (${TZ})`, w: 170, card: 'secondary' },
      ]}
      rows={mine.map((o) => ({
        id: o.id,
        k: isOpen(o) ? 'open' : 'done',
        onClick: () => go({ to: '/orders/$orderId', params: { orderId: o.id } }),
        label: `Open order ${o.id}`,
        c: [
          { v: o.id, id: true, sort: o.id },
          { v: o.prop || 'No address on file', s: [o.co, o.st].filter(Boolean).join(', ') },
          { v: PRODUCTS.find((p) => p.id === o.pr)?.n ?? o.pr, s: o.pr },
          { raw: <Status code={o.stt} />, v: statusName(o.stt, statuses), sort: statusName(o.stt, statuses) },
          { v: fmtDT(o.due), raw: <Due bare at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone={TZ} />, sort: +o.due },
        ],
      }))}
      emptyText={`No order from ${client} that you can open. Orders taken in for ${client} show here.`}
    />
  )
}
