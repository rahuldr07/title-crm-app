import { useMemo, useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useUrlQuery } from '@/shared/hooks/useUrlQuery'
import { DataTable } from '@/shared/ui/DataTable'
import { Due, Status } from '@/shared/ui/Chip'
import { useTablePrefs } from '@/shared/ui/tablePrefs'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { TZ, fmtDT } from '@/shared/lib/format'
import { PRODUCTS } from '@/data/catalog'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { deliveryOf, isOpen, standingOf } from '@/domain/orders/orderState'
import { useOrdersList } from '@/domain/orders/useOrdersList'

const VIEW: Record<string, string> = { all: 'all', open: 'open', done: 'delivered' }

export function ClientOrders({ client }: { client: string }) {
  const go = useGo()
  const statuses = useStatuses()
  const size = useTablePrefs().size ?? 25
  const phone = useMediaQuery('(max-width: 639px)')
  const [pill, setPill] = useState('all')
  const [page, setPage] = useState(0)
  const [q, setQ] = useState('')
  const { query: text, setQuery } = useUrlQuery('', (v) => {
    setQ(v)
    setPage(0)
  })
  const query = useMemo(() => viewQuery(VIEW[pill] ?? 'all', { filters: { client: [client], query: q }, sort: 'received', dir: 'desc', limit: size, offset: page * size, counts: true }), [pill, client, q, size, page])
  const list = useOrdersList(query, { queue: false, grows: phone, filtered: false })
  const view = list.counts?.view
  return (
    <DataTable
      mobile="cards"
      noun="orders"
      min={760}
      search={`Search ${client} orders`}
      query={text}
      onQuery={setQuery}
      loading={list.loading}
      page={page}
      onPage={setPage}
      pills={[
        { key: 'all', label: 'All', count: view?.all ?? 0 },
        { key: 'open', label: 'Being worked', count: view?.open ?? 0 },
        { key: 'done', label: 'Sent', count: view?.delivered ?? 0 },
      ]}
      activePill={pill}
      onPill={(k) => {
        setPill(k)
        setPage(0)
      }}
      server={{ matched: list.total, more: list.more, fetching: list.fetching, failed: list.failed, onRetry: list.retry }}
      cols={[
        { l: 'Order', w: 150, card: 'primary' },
        { l: 'Property', w: 260, f: 1.4, card: 'secondary' },
        { l: 'Product', w: 170, hideBelow: 'md', card: 'hide' },
        { l: 'Stage', w: 150, card: 'secondary' },
        { l: `Due (${TZ})`, w: 170, card: 'secondary' },
      ]}
      rows={list.rows.map((o) => ({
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
