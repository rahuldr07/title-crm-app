import { Icon } from '@/shared/ui/Icon'
import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { useRouter, useSearch } from '@tanstack/react-router'
import { STAGES } from '@/data/org'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { useOrderBook } from '@/domain/orders/orderBook'
import { feeCell } from '@/domain/orders/orderFee'
import { orderById } from '@/domain/orders/orders'
import { filtersSet, orderViewer, pillsFor, searchText } from '@/domain/orders/ordersFilter'
import { FACET_KEY, searchOf, viewQuery } from '@/domain/orders/ordersQuery'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { accountName } from '@/domain/people/accountName'
import { useStaff, whoName } from '@/domain/people/roster'
import { useGo } from '@/shared/hooks/useGo'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { useUrlQuery } from '@/shared/hooks/useUrlQuery'
import { now, wallNow } from '@/shared/lib/clock'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { TZ, fmtDT } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Btn, IconButton, LinkButton, Pill } from '@/shared/ui/Button'
import { Due, Status } from '@/shared/ui/Chip'
import { CopyButton } from '@/shared/ui/CopyButton'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Seg } from '@/shared/ui/Seg'
import { savedViews, usePageSize } from '@/shared/ui/tablePrefs'
import { useUi } from '@/shared/ui/UiProvider'
import { useVariant } from '@/shared/lib/appearance'
import { useInboxCount } from './inbox/inboxCount'
import { OrderPeek } from './OrderPeek'
import { StageCircles, StagesHead } from './StageCircles'
import { OrdersBoard } from './OrdersBoard'
import { OrdersFilterBar } from './OrdersFilterBar'
import { MY_NEEDS, NEEDS, OrdersHead, SAVED } from './OrdersHead'
import { NeedsYou } from './NeedsYou'
import { ProductCode } from './ProductCode'
import { StageHolders } from './StageHolders'
import { useListAssign } from './useListAssign'
import { signalText, toneOf, withOf, yourPart } from './orderRows'
import { homeSort, queryOf, rememberOrderList, rememberOrdersView, sameSearch, savedSearch } from './ordersView'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import type { OrdersView } from './ordersSearch'

const COUNT_NOUN: Readonly<Record<string, string>> = { open: 'open orders', delivered: 'delivered orders', finished: 'finished orders', late: 'late orders' }

const RECORDS: readonly string[] = ['delivered', 'finished', 'all']

const BOARDLESS: readonly string[] = ['delivered', 'finished']

const BOARD_ROWS = 100
const PAGE_ROWS = 6

export default function Orders() {
  const statuses = useStatuses()
  const stageName = useStageName()
  const { me, tenant, can, account } = useSession()
  const { toast } = useUi()
  const navigate = useGo()
  const staff = useStaff()
  const lead = can('all')
  const touch = useMediaQuery('(pointer: coarse), (max-width: 639px)')
  const phone = useMediaQuery('(max-width: 639px)')
  const viewer = useMemo(() => orderViewer(me, lead), [me, lead])
  const view = useSearch({ from: '/orders' })
  const readAll = !lead && can('orders.read_all')
  const wide = lead || (readAll && view.scope === 'all')
  const pills = useMemo(() => pillsFor(viewer, wide), [viewer, wide])
  const needs = lead ? NEEDS : wide ? [] : MY_NEEDS
  const pill = view.pill === 'all' || pills.some((p) => p.key === view.pill) ? (view.pill ?? pills[0]!.key) : pills[0]!.key
  useEffect(() => rememberOrdersView(view), [view])

  const setView = (patch: OrdersView) => {
    const next = Object.fromEntries(Object.entries({ ...view, ...('peek' in patch ? {} : { p: '' }), ...patch }).filter(([k, v]) => v && v !== (k === 'pill' ? pills[0]?.key : 'all'))) as OrdersView
    navigate({ to: '/orders', search: next, replace: true })
  }
  const { query, setQuery, clear } = useUrlQuery(view.q ?? '', (q) => setView({ q }))

  const book = useOrderBook()
  const mayCreate = can('all') && (!book.server || book.caps.create)
  const board = view.view === 'board'
  const record = RECORDS.includes(pill)
  const home = homeSort(pill)
  const reference = useVariant() === 'reference'
  const chosen = usePageSize()
  const size = reference && !phone ? PAGE_ROWS : chosen
  const page = Math.max(0, (Number(view.p) || 1) - 1)
  const filterKey = JSON.stringify(savedSearch({ ...view, q: searchOf({ query: view.q }) ?? '' }))
  const orderQuery = useMemo(() => queryOf(JSON.parse(filterKey) as OrdersView, pill, board ? BOARD_ROWS : size, !board && (record || (reference && !phone)) ? page * size : 0), [filterKey, pill, board, size, record, page, phone, reference])
  const filters = orderQuery.filters
  const filtered = filtersSet(filters) > 0 || !!searchOf(filters)
  const list = useOrdersList(orderQuery, { queue: board || !record, grows: board || phone || (!reference && !record), filtered })
  const owner = `${me.id}|${tenant.id}`
  useEffect(() => rememberOrderList(orderQuery, owner), [orderQuery, owner])
  const shown = list.rows
  const tally = list.counts
  const at = useMemo(() => (book.server ? wallNow() : now()), [book.server])
  const names = useMemo(() => new Map(shown.flatMap((o) => o.srv?.stages.flatMap((s) => (s.assignee && s.assigneeName ? [[s.assignee, s.assigneeName] as const] : [])) ?? [])), [shown])
  const nameOf = useCallback((id: string) => names.get(id) ?? (book.server ? accountName(id, staff, { accountId: account?.account_id, name: account?.name }) : whoName(id)), [names, book.server, staff, account])
  const mineOnServer = !wide && book.server
  const myWaiting = useOrdersList(useMemo(() => viewQuery('my-waiting', { filters, limit: 1 }), [filters]), { queue: false, grows: false, filtered: false, skip: !mineOnServer }).total
  const rest = useOrdersList(useMemo(() => viewQuery(pills[0]!.key, { filters, limit: 1, counts: true }), [pills, filters]), { queue: false, grows: false, filtered: false, skip: !mineOnServer || pill !== 'my-waiting' }).counts
  const views = mineOnServer && pill === 'my-waiting' ? rest?.view : tally?.view
  const pillCounts = useMemo(() => new Map<string, number>(pills.map((p) => [p.key, mineOnServer && p.key === 'my-waiting' ? myWaiting : (views?.[p.key] ?? 0)])), [pills, views, mineOnServer, myWaiting])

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
  const peeked = view.peek ? orderById(view.peek) : undefined

  const signed = shown.some((o) => !!signalText(o))
  const assignStage = useListAssign()
  const parted = wide || shown.some((o) => {
    const part = yourPart(o, me, withOf(o, at, nameOf), stageName)
    return !part.mine || !!part.line
  })
  const rows: DataRow[] = useMemo(() => shown.map((o) => {
    const w = withOf(o, at, nameOf)
    const part = wide ? null : yourPart(o, me, w, stageName)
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
              <span className={reference ? 'inline-flex items-center' : 'tf-reveal'}>
                <CopyButton value={o.id} what="order number" />
                <IconButton size="icon" className="h-7 w-7" label={`Quick look at order ${o.id}`} onClick={() => peek(o.id)}>
                  <Icon name="eye" />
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
        ...(wide ? [{ raw: <StageCircles order={o} /> }] : []),
        ...(parted ? [part ? { v: part.mine ? part.line || 'At my stage' : 'View only', s: part.mine ? null : part.line || null, sort: part.mine ? 0 : 1 } : { v: w.who || null, s: w.state || null, sort: w.who }] : []),
        { v: fmtDT(o.due), raw: <Due bare at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone={TZ} />, sort: +o.due },
        { raw: <StageHolders order={o} nameOf={nameOf} stageName={stageName} onPick={assignStage(o)} /> },
        ...(signed ? [{ v: signs || null, small: true, sort: signs }] : []),
      ],
    }
  }), [shown, at, nameOf, stageName, statuses, open, peek, wide, me, touch, parted, signed, assignStage, reference])


  const clearFilters = () => {
    clear()
    setView({ q: '', ...Object.fromEntries(Object.values(FACET_KEY).map((k) => [k, ''])) })
  }

  const withFee = can('pricing')
  const exportOrders = () => {
    const out = downloadCSV(csvName('orders', book.server ? wallNow() : undefined), [
      ['Order', 'Client', 'Product', 'Property', 'County', 'State', 'Stage', `Due (${TZ})`, `Received (${TZ})`, ...(withFee ? ['Fee'] : []), ...STAGES.map((s) => stageName(s))],
      ...shown.map((o) => [o.id, o.cl, o.pr, o.prop, o.co, o.st, statusName(o.stt, statuses), fmtDT(o.due), fmtDT(o.recv), ...(withFee ? [feeCell(o)] : []), ...STAGES.map((s) => (o.a[s] ? whoName(o.a[s]) : ''))]),
    ])
    toast({ title: 'Orders exported', rec: out.name, text: `${out.rows.length - 1} rows${shown.length < list.total ? ` of ${list.total}. Load more rows to include the rest` : ''}.` })
  }

  const filterBar = (menu?: ReactNode) => (
    <OrdersFilterBar
      counts={tally}
      filters={filters}
      view={view}
      home={home}
      viewerId={viewer.id}
      nameOf={nameOf}
      shown={list.total}
      total={list.base}
      query={query}
      onQuery={setQuery}
      setView={setView}
      onClear={clearFilters}
      menu={menu}
      lead={!reference && needs.some((key) => key === pill || (pillCounts.get(key) ?? 0) > 0) ? <NeedsYou items={needs.map((key) => ({ key, count: pillCounts.get(key) ?? 0 }))} active={pill} onPick={(key) => pick(key ?? pills[0]!.key)} /> : undefined}
      views={reference && needs.length ? <Pill on={!needs.includes(pill)} onClick={() => pick(pills[0]!.key)}>All</Pill> : undefined}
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
        needs={needs}
        onPick={pick}
        inbox={inbox}
        sub={lead ? (reference ? 'Manage, track and update title search orders.' : undefined) : wide ? 'Every order in the company. Only the people on an order can change it.' : viewer.qc ? 'Orders you check, and the ones on their way to you.' : 'The orders you are on. You can work the ones at your stage and read the rest.'}
        actions={
          <>
            {readAll ? <Seg label="Whose orders" value={wide ? 'all' : 'mine'} onChange={(v) => navigate({ to: '/orders', search: { ...(v === 'all' ? { scope: 'all' } : {}), ...(board ? { view: 'board' } : {}) }, replace: true })} options={[['mine', 'Mine'], ['all', 'All orders']]} /> : null}
            <Seg label="View" value={board ? 'board' : 'list'} onChange={(v) => setView({ view: v === 'board' ? 'board' : '' })} options={[['list', 'List'], ['board', 'Board']]} />
            {mayCreate ? <Btn onClick={() => navigate({ to: '/orders/new' })}>＋ New order</Btn> : null}
          </>
        }
        more={[{ label: 'Export', onSelect: exportOrders }]}
      />

      {reference ? <NeedsYou items={needs.map((key) => ({ key, count: pillCounts.get(key) ?? 0 }))} active={pill} onPick={(key) => pick(key ?? pills[0]!.key)} /> : null}

      {board ? (
        <div className="tf-fill">
          {filterBar()}
          {BOARDLESS.includes(pill) ? (
            <Banner tone="info" title="The board shows open orders" margin="0 0 12px" action={<Btn variant="outline" onClick={() => setView({ view: '' })}>Show the list</Btn>}>
              {pills.find((p) => p.key === pill)?.label ?? 'This view'} holds orders that are no longer moving, so they are on the list, not the board.
            </Banner>
          ) : (
            <>
              <OrdersBoard orders={shown} onOpen={openFromBoard} onAll={(stage) => navigate({ to: '/orders', search: { ...view, view: undefined, p: undefined, stage } })} nameOf={nameOf} at={at} />
              <p className="m-0 mt-3 flex flex-wrap items-center gap-3 text-13" aria-live="polite">
                {list.loading ? 'Loading the orders.' : `Each column shows its first five, counted from ${shown.length} of ${list.total} orders${list.more ? ' loaded so far' : ''}. View all opens the full list.`}
                {list.more ? <Btn variant="outline" onClick={list.more}>Show more</Btn> : null}
                {list.failed ? <LinkButton onClick={list.retry}>Could not refresh. Try again</LinkButton> : null}
              </p>
            </>
          )}
        </div>
      ) : (
        <DataTable fill
          bar={filterBar}
          mobile="cards"
          noun="orders"
          countNoun={COUNT_NOUN[pill] ?? 'orders'}
          loading={list.loading}
          total={list.base}
          onClear={filtered || query.trim() ? clearFilters : undefined}
          server={{
            matched: list.total,
            sort: { key: view.sort ?? home, desc: orderQuery.dir === 'desc' },
            onSort: (key, desc) => setView({ sort: !key || key === home ? '' : key, dir: desc ? 'desc' : '' }),
            more: list.more,
            fetching: list.fetching,
            failed: list.failed,
            onRetry: list.retry,
          }}
          features={{ select: lead, ...(reference ? { menu: false } : {}) }}
          min={980}
          cols={[
            { l: 'Order', w: 140, card: 'primary' },
            { l: 'Property', w: 160, f: 1.4, card: 'secondary', skey: 'property' },
            { l: 'Stage', w: 130, card: 'secondary', skey: 'stage' },
            ...(wide ? [{ l: 'Stages', head: <StagesHead />, w: 172, sort: false, card: 'hide' as const }] : []),
            ...(parted ? [{ l: wide ? 'Assigned to' : 'Your part', w: 150, card: wide ? ('hide' as const) : ('secondary' as const), ...(wide ? { skey: 'holder', hideBelow: 'xl' as const } : {}) }] : []),
            { l: `Due (${TZ})`, w: 150, card: 'secondary', skey: 'due' },
            { l: 'Stage owners', w: 200, card: 'hide' as const, sort: false },
            ...(signed ? [{ l: 'Signals', w: 120, hideBelow: 'lg' as const }] : []),
          ]}
          rows={rows}
          {...(reference && !phone ? { pageSize: PAGE_ROWS } : {})}
          {...(RECORDS.includes(pill) || (reference && !phone) ? { page: (Number(view.p) || 1) - 1, onPage: (i: number) => navigate({ to: '/orders', search: { ...view, p: i ? String(i + 1) : undefined }, replace: true }) } : { kind: 'queue' as const })}
          emptyText={list.failed ? 'The orders could not be read from the server.' : list.base ? 'No orders in this view match these filters. Remove a filter above, or clear them all.' : wide ? 'No orders are in this view.' : 'Nothing here right now. Orders show up here on their own when they reach you.'}
        />
      )}

      <OrderPeek part={peeked && !wide ? yourPart(peeked, me, withOf(peeked, at, nameOf), stageName) : undefined} order={peeked} onClose={() => setView({ peek: '' })} onOpen={openFromPeek} onAssign={can('assign') ? (id) => navigate({ to: '/orders/$orderId', params: { orderId: id }, search: { tab: 'Assignment' } }) : undefined} />
    </>
  )
}
