import { useCallback, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useRouter, useSearch } from '@tanstack/react-router'
import { STAGES } from '@/data/org'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { useOrderBook } from '@/domain/orders/orderBook'
import { feeCell } from '@/domain/orders/orderFee'
import { ordersFor, useOrders } from '@/domain/orders/orders'
import { filtersSet, matchesFilters, matchesPill, orderViewer, pillsFor, searchText } from '@/domain/orders/ordersFilter'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { whoName } from '@/domain/people/roster'
import { useGo } from '@/shared/hooks/useGo'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { now, wallNow } from '@/shared/lib/clock'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { TZ, fmtDT } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Btn, IconButton } from '@/shared/ui/Button'
import { Due, Status } from '@/shared/ui/Chip'
import { CopyButton } from '@/shared/ui/CopyButton'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Glyph } from '@/shared/ui/IntentIcon'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Seg'
import { savedViews, useTablePrefs } from '@/shared/ui/tablePrefs'
import { useUi } from '@/shared/ui/UiProvider'
import { useInboxCount } from './inbox/inboxCount'
import { OrderPeek } from './OrderPeek'
import { OrdersBoard } from './OrdersBoard'
import { OrdersFilterBar } from './OrdersFilterBar'
import { NEEDS, OrdersHead, SAVED } from './OrdersHead'
import { NeedsYou } from './NeedsYou'
import { ProductCode } from './ProductCode'
import { orderSignals, signalText, toneOf, withOf, yourPart } from './orderRows'
import { FACET_KEY, filtersOf, rememberOrderList, rememberOrdersView, sameSearch, savedSearch, sortOrders } from './ordersView'
import type { OrdersView } from './ordersSearch'

const COUNT_NOUN: Readonly<Record<string, string>> = { open: 'open orders', delivered: 'delivered orders', finished: 'finished orders', late: 'late orders' }

const RECORDS: readonly string[] = ['delivered', 'finished', 'all']

const BOARDLESS: readonly string[] = ['delivered', 'finished']

export default function Orders() {
  const statuses = useStatuses()
  const stageName = useStageName()
  const { me, tenant, can } = useSession()
  const { toast } = useUi()
  const navigate = useGo()
  useTablePrefs()
  const lead = can('all')
  const touch = useMediaQuery('(pointer: coarse), (max-width: 639px)')
  const viewer = useMemo(() => orderViewer(me, lead), [me, lead])
  const pills = useMemo(() => pillsFor(viewer), [viewer])

  const view = useSearch({ from: '/orders' })
  const pill = view.pill === 'all' || pills.some((p) => p.key === view.pill) ? (view.pill ?? pills[0]!.key) : pills[0]!.key
  const urlQuery = view.q ?? ''
  const [query, setQuery] = useState(urlQuery)
  const [seenQuery, setSeenQuery] = useState(urlQuery)
  if (seenQuery !== urlQuery) {
    setSeenQuery(urlQuery)
    setQuery(urlQuery)
  }
  useEffect(() => rememberOrdersView(view), [view])

  const setView = (patch: OrdersView) => {
    const next = Object.fromEntries(Object.entries({ ...view, ...('peek' in patch ? {} : { p: '' }), ...patch }).filter(([k, v]) => v && v !== (k === 'pill' ? pills[0]?.key : 'all'))) as OrdersView
    navigate({ to: '/orders', search: next, replace: true })
  }
  const askFor = (q: string) => {
    setQuery(q)
    setView({ q })
  }

  const orders = useOrders()
  const book = useOrderBook()
  const mayCreate = can('all') && (!book.server || book.caps.create)
  const [clock, setClock] = useState(() => now().getTime())
  const [seenOrders, setSeenOrders] = useState(orders)
  if (seenOrders !== orders) {
    setSeenOrders(orders)
    setClock(now().getTime())
  }
  const at = useMemo(() => new Date(clock), [clock])
  const scope = useMemo(() => ordersFor(me, orders), [me, orders])
  const searchFor = useDeferredValue(query)
  const filterKey = JSON.stringify(savedSearch({ ...view, q: searchFor }))
  const filters = useMemo(() => {
    const v = JSON.parse(filterKey) as OrdersView
    return filtersOf(v, v.q ?? '')
  }, [filterKey])
  const names = useMemo(() => new Map(scope.flatMap((o) => o.srv?.stages.flatMap((s) => (s.assignee && s.assigneeName ? [[s.assignee, s.assigneeName] as const] : [])) ?? [])), [scope])
  const nameOf = useCallback((id: string) => names.get(id) ?? whoName(id), [names])

  const matched = useMemo(() => scope.filter((o) => matchesFilters(o, filters, viewer, at, orderSignals)), [scope, filters, viewer, at])
  const inPill = useMemo(() => scope.filter((o) => matchesPill(o, pill, viewer, at)), [scope, pill, viewer, at])
  const sort = view.sort
  const shown = useMemo(() => sortOrders(matched.filter((o) => matchesPill(o, pill, viewer, at)), sort), [matched, pill, viewer, at, sort])
  const pillCounts = useMemo(() => new Map<string, number>(pills.map((p) => [p.key, matched.filter((o) => matchesPill(o, p.key, viewer, at)).length])), [pills, matched, viewer, at])
  const board = view.view === 'board'

  const saved = savedViews(me.id)
  const here = savedSearch(view)
  const activeSaved = saved.find((v) => sameSearch(v.search, here))
  const tabs = [
    ...pills.map((p) => ({ ...p, count: pillCounts.get(p.key) ?? 0 })),
    ...saved.map((v) => ({ key: `${SAVED}${v.name}`, label: v.name })),
  ]
  const inbox = useInboxCount()
  const pick = (key: string) => {
    if (key === 'inbox') return navigate({ to: '/orders/inbox' })
    const s = saved.find((v) => `${SAVED}${v.name}` === key)
    navigate({ to: '/orders', search: s ? { ...s.search, ...(board ? { view: 'board' } : {}) } : { ...view, pill: key === pills[0]?.key ? undefined : key, p: undefined }, replace: true })
  }

  const open = useCallback((id: string) => navigate({ to: '/orders/$orderId', params: { orderId: id }, state: { orderList: true } }), [navigate])
  const router = useRouter()
  const openFromPeek = useCallback((id: string) => void router.navigate({ to: '/orders', search: ({ peek: _open, ...rest }: OrdersView) => rest, replace: true }).then(() => open(id)), [router, open])
  const openFromBoard = useCallback((id: string) => navigate({ to: '/orders/$orderId', params: { orderId: id } }), [navigate])
  const peek = useCallback((id: string) => navigate({ to: '/orders', search: (prev: OrdersView) => ({ ...prev, peek: id }), replace: true }), [navigate])
  const peeked = view.peek ? scope.find((o) => o.id === view.peek) : undefined

  const rows: DataRow[] = useMemo(() => shown.map((o) => {
    const w = withOf(o, at, nameOf)
    const part = lead ? null : yourPart(o, me, w, stageName)
    const signs = signalText(o)
    return {
      id: o.id,
      onClick: () => (touch ? peek : open)(o.id),
      tone: toneOf(o, at),
      label: touch ? `order ${o.id}` : `Open order ${o.id}`,
      search: searchText(o),
      c: [
        {
          v: touch ? o.id : (
            <span className="inline-flex items-center gap-1">
              {o.id}
              <span className="tf-reveal">
                <CopyButton value={o.id} what="order number" />
                <IconButton size="icon" className="h-7 w-7" label={`Quick look at order ${o.id}`} onClick={() => peek(o.id)}>
                  <Glyph>
                    <path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
                    <circle cx="8" cy="8" r="2" />
                  </Glyph>
                </IconButton>
              </span>
            </span>
          ),
          id: true,
          sort: o.id,
          s: (
            <>
              {o.cl} · <ProductCode code={o.pr} />
            </>
          ),
        },
        { v: o.prop, raw: <span className="block max-w-[32ch] truncate" title={o.prop || undefined}>{o.prop || 'No address on file'}</span>, s: [o.co, o.st].filter(Boolean).join(', ') },
        { raw: <Status code={o.stt} />, sort: statusName(o.stt, statuses) },
        part ? { v: part.mine ? 'At my stage' : 'View only', s: part.line || null, sort: part.mine ? 0 : 1 } : { v: w.who || null, s: w.state || null, sort: w.who },
        { v: fmtDT(o.due), raw: <Due bare at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone={TZ} />, sort: +o.due },
        { v: signs || null, small: true, sort: signs },
      ],
    }
  }), [shown, at, nameOf, stageName, statuses, open, peek, lead, me, touch])

  const clearFilters = () => {
    setQuery('')
    setView({ q: '', ...Object.fromEntries(Object.values(FACET_KEY).map((k) => [k, ''])) })
  }

  const withFee = can('pricing')
  const exportOrders = () => {
    const out = downloadCSV(csvName('orders', book.server ? wallNow() : undefined), [
      ['Order', 'Client', 'Product', 'Property', 'County', 'State', 'Stage', `Due (${TZ})`, `Received (${TZ})`, ...(withFee ? ['Fee'] : []), ...STAGES.map((s) => stageName(s))],
      ...shown.map((o) => [o.id, o.cl, o.pr, o.prop, o.co, o.st, statusName(o.stt, statuses), fmtDT(o.due), fmtDT(o.recv), ...(withFee ? [feeCell(o)] : []), ...STAGES.map((s) => (o.a[s] ? whoName(o.a[s]) : ''))]),
    ])
    toast({ title: 'Orders exported', rec: out.name, text: `${out.rows.length - 1} rows.` })
  }

  const filterBar = (menu?: ReactNode) => (
    <OrdersFilterBar
      orders={inPill}
      filters={filters}
      view={view}
      viewer={viewer}
      at={at}
      signals={orderSignals}
      nameOf={nameOf}
      shown={shown.length}
      total={inPill.length}
      truncated={book.server && book.truncated}
      query={query}
      onQuery={askFor}
      setView={setView}
      onClear={clearFilters}
      menu={menu}
      counted={board}
      noun={COUNT_NOUN[pill] ?? 'orders'}
      saved={saved.map((v) => v.name)}
      active={activeSaved?.name}
    />
  )

  return (
    <>
      <OrdersHead
        views={tabs}
        active={activeSaved ? `${SAVED}${activeSaved.name}` : pill}
        onPick={pick}
        inbox={inbox}
        sub={lead ? undefined : viewer.qc ? 'Orders you check, and the ones on their way to you.' : 'The orders you are on. You can work the ones at your stage and read the rest.'}
        actions={
          <>
            <Seg label="View" value={board ? 'board' : 'list'} onChange={(v) => setView({ view: v === 'board' ? 'board' : '' })} options={[['list', 'List'], ['board', 'Board']]} />
            {mayCreate ? <Btn onClick={() => navigate({ to: '/orders/new' })}>＋ New order</Btn> : null}
          </>
        }
        more={[{ label: 'Export', onSelect: exportOrders }]}
      />

      <NeedsYou items={NEEDS.map((key) => ({ key, count: pillCounts.get(key) ?? 0 }))} active={pill} onPick={(key) => pick(key ?? pills[0]!.key)} />

      {book.server && book.unread ? (
        <Banner tone="warning" title="The orders could not be read from the server" margin="0 0 12px">
          Nothing is shown here rather than the seed orders, which are not this company’s. Reload to try again.
        </Banner>
      ) : null}
      {book.server && book.loading ? <Note top={8}>Loading the orders from the server.</Note> : null}

      {book.server && book.truncated ? (
        <Banner tone="info" title="Showing the newest orders only" margin="0 0 12px">
          The register holds the most recent 1,000 orders; search by order number to reach older ones.
        </Banner>
      ) : null}

      {board ? (
        <div className="tf-fill">
          {filterBar()}
          {BOARDLESS.includes(pill) ? (
            <Banner tone="info" title="The board shows open orders" margin="0 0 12px" action={<Btn variant="outline" onClick={() => setView({ view: '' })}>Show the list</Btn>}>
              {pills.find((p) => p.key === pill)?.label ?? 'This view'} holds orders that are no longer moving, so they are on the list, not the board.
            </Banner>
          ) : (
            <OrdersBoard orders={shown} onOpen={openFromBoard} nameOf={nameOf} at={at} />
          )}
        </div>
      ) : (
        <DataTable
          fill
          bar={filterBar}
          mobile="cards"
          noun="orders"
          countNoun={COUNT_NOUN[pill] ?? 'orders'}
          onOrder={(ids) => rememberOrderList(ids, `${me.id}|${tenant.id}`)}
          total={inPill.length}
          onClear={filtersSet(filters) > 0 || query.trim() ? clearFilters : undefined}
          features={{ select: true }}
          min={980}
          cols={[
            { l: 'Order', w: 150, card: 'primary' },
            { l: 'Property', w: 160, f: 1.4, card: 'secondary' },
            { l: 'Stage', w: 140, card: 'secondary' },
            { l: lead ? 'With' : 'Your part', w: 170, card: lead ? 'hide' : 'secondary' },
            { l: `Due (${TZ})`, w: 150, card: 'secondary' },
            { l: 'Signals', w: 120, hideBelow: 'lg' },
          ]}
          rows={rows}
          {...(RECORDS.includes(pill) ? { page: (Number(view.p) || 1) - 1, onPage: (i: number) => navigate({ to: '/orders', search: { ...view, p: i ? String(i + 1) : undefined }, replace: true }) } : { kind: 'queue' as const })}
          emptyText={inPill.length ? 'No orders in this view match these filters. Remove a filter above, or clear them all.' : lead ? 'No orders are in this view.' : 'Nothing here right now. Orders show up here on their own when they reach you.'}
        />
      )}

      <OrderPeek part={peeked && !lead ? yourPart(peeked, me, withOf(peeked, at, nameOf), stageName) : undefined} order={peeked} onClose={() => setView({ peek: '' })} onOpen={openFromPeek} onAssign={can('assign') ? (id) => navigate({ to: '/orders/$orderId', params: { orderId: id }, search: { tab: 'Assignment' } }) : undefined} />
    </>
  )
}
