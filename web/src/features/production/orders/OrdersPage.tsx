import { wallNow } from '@/shared/lib/clock'
import { feeCell } from '@/domain/orders/orderFee'
import { useNaming, useStageName } from '@/domain/company/naming'
import { CopyButton } from '@/shared/ui/CopyButton'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { OrderPeek } from './OrderPeek'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Owners } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Btn, IconButton, Pill } from '@/shared/ui/Button'
import { Glyph } from '@/shared/ui/IntentIcon'
import { Seg } from '@/shared/ui/Tabs'
import { FilterBar, StagePipeline } from '@/shared/ui/FilterBar'
import { QuickViews } from '@/shared/ui/QuickViews'
import { filterSummary } from '@/shared/lib/filterSummary'
import { OrdersBoard } from './OrdersBoard'
import { boardParts, byDue } from './orderBoard'
import { Due, Status } from '@/shared/ui/Chip'
import { PageHead } from '@/shared/ui/PageHead'
import { Combobox } from '@/shared/ui/Combobox'
import { DatePicker } from '@/shared/ui/DatePicker'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { stageCounts } from '@/domain/orders/stageCounts'
import { DEFAULT_PILL, DUE_WINDOWS, ORDER_PILLS, countyKey, facetOk, matchesQuery, pillKeys, searchText, viewOk, type OrdersFilter, type Skip } from '@/domain/orders/ordersFilter'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { rememberOrdersView, type OrdersView } from './ordersView'
import { ordersFor, useOrders, waitingOn } from '@/domain/orders/orders'
import { ASSIGN_STAGES, STAGES } from '@/data/org'
import { ProductCode } from './ProductCode'
import { US_STATES } from '@/data/catalog'
import { TZ, fmtDT, fmtDate, isDate, iso, parseIso } from '@/shared/lib/format'
import { deliveryOf, isOpen, orderState, standingOf } from '@/domain/orders/orderState'
import { routeNeeds } from '@/domain/auth/permissions'
import { hh, orderAtRisk, orderPlan } from '@/domain/assignment/sla'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { whoName, useStaff, findPerson } from '@/domain/people/roster'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { Note } from '@/shared/ui/Layout'
import { useOrderBook } from '@/domain/orders/orderBook'

const uniq = (xs: string[]) => [...new Set(xs)].sort()
const list = (s: string | undefined): string[] => (s ? s.split(',') : [])
const joined = (xs: string[]): string => xs.join(',')
const or = (xs: string[]): string => xs.join(' or ')

export default function Orders() {
  const roster = useStaff()
  const statuses = useStatuses()
  const stageName = useStageName()
  const naming = useNaming()
  const st = (k: string) => statusName(k, statuses)
  const { me, can } = useSession()
  const { toast } = useUi()
  const navigate = useGo()

  const view = useSearch({ from: '/orders' })
  const pill = view.pill ?? DEFAULT_PILL
  const products = list(view.pr)
  const clients = list(view.cl)
  const stages = pill === 'done' ? [] : list(view.stage)
  const urlQuery = view.q ?? ''
  const [query, setQuery] = useState(urlQuery)
  const [seenQuery, setSeenQuery] = useState(urlQuery)
  if (seenQuery !== urlQuery) {
    setSeenQuery(urlQuery)
    setQuery(urlQuery)
  }
  const dept = view.dept ?? 'all'
  const staff = view.staff ?? 'all'
  const dueDate = view.due ?? 'all'
  const county = view.co ?? 'all'
  const dueWindow = view.dw ?? 'all'
  const owner = view.own ?? 'all'

  useEffect(() => rememberOrdersView(view), [view])

  const setView = (patch: OrdersView) => {
    const next = Object.fromEntries(Object.entries({ ...view, ...patch }).filter(([k, v]) => v && v !== (k === 'pill' ? DEFAULT_PILL : 'all'))) as OrdersView
    navigate({ to: '/orders', search: next, replace: true })
  }
  const setPill = (v: string) => setView({ pill: v })
  const askFor = (q: string) => {
    setQuery(q)
    setView({ q })
  }
  const setStaff = (v: string) => setView({ staff: v })
  const setDueDate = (v: string) => setView({ due: v })

  const reportsNeed = routeNeeds('reports')
  const mayReport = !reportsNeed || can(reportsNeed)

  const orders = useOrders()
  const book = useOrderBook()
  const mayCreate = can('all') && (!book.server || book.caps.create)
  const scope = useMemo(() => ordersFor(me, orders), [me, orders])
  const searchFor = useDeferredValue(query)

  const filter: OrdersFilter = { stages, clients, products, dept, staff, due: dueDate, county, window: dueWindow, owner, pill, query: searchFor }
  const filterKey = JSON.stringify({ ...filter, query: '' })
  const base = useMemo(
    () => scope.filter((o) => facetOk(o, filter) && matchesQuery(o, searchFor)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `filter` is rebuilt each render; `filterKey` is its value
    [scope, filterKey, searchFor],
  )
  const keysOf = useMemo(() => new Map(base.map((o) => [o.id, pillKeys(o)])), [base])
  const counts = stageCounts(scope, (o) => facetOk(o, filter, 'stage') && viewOk(o, filter))
  const countOf = (skip: Skip, v: string) =>
    String(
      scope.filter((o) => (skip === 'co' ? countyKey(o) : o[skip === 'cl' ? 'cl' : 'pr']) === v && facetOk(o, filter, skip) && viewOk(o, filter)).length,
    )
  const board = view.view === 'board'
  const peeked = view.peek ? scope.find((o) => o.id === view.peek) : undefined
  const open = (id: string) => navigate({ to: '/orders/$orderId', params: { orderId: id } })

  const peek = (id: string) => navigate({ to: '/orders', search: (prev: OrdersView) => ({ ...prev, peek: id }), replace: true })

  const rows: DataRow[] = useMemo(() => byDue(base).map((o) => {
    const plan = o.srv ? null : orderPlan(o)
    const gaps = waitingOn(o).length
    return {
      id: o.id,
      k: keysOf.get(o.id) ?? pillKeys(o),
      onClick: () => open(o.id),
      ...(orderState(o) === 'late' ? { className: 'is-late' } : {}),
      label: `Open order ${o.id}`,
      search: searchText(o),
      c: [
        {
          v: (
            <span className="inline-flex items-center gap-1">
              {o.id}
              <CopyButton value={o.id} what="order number" />
            </span>
          ),
          mono: true,
          sort: o.id,
          s: (
            <>
              {o.cl} · <ProductCode code={o.pr} />
            </>
          ),
        },
        { v: o.prop, s: [o.co, o.st].filter(Boolean).join(', ') },
        { raw: <Status code={o.stt} />, sort: st(o.stt) },
        {
          sort: +o.due,
          raw: (
            <>
              <Due at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone="ET" />
              {o.srv ? (
                o.srv.slaStanding === 'at_risk' ? <div className="tf-cell-sub text-warning-strong">at risk of missing its deadline</div> : null
              ) : plan && orderAtRisk(o) ? (
                <div className="tf-cell-sub text-destructive-strong">short {hh(plan.short)} for the stages left</div>
              ) : plan?.behind ? (
                <div className="tf-cell-sub text-warning-strong">
                  behind its {stageName(plan?.rows.find((r) => r.behind)?.stage ?? '')} checkpoint
                </div>
              ) : null}
            </>
          ),
        },
        {
          sort: o.srv ? undefined : gaps,
          raw: o.srv ? (
            <Owners
              stages={o.srv.stages.map((s) => ({
                name: s.assigneeName ?? null,
                conflict: false,
                title: `${s.name}: ${s.assigneeName ?? 'unassigned'}${s.workingSince ? ' — working on it now' : ''}`,
                onOpen: undefined,
              }))}
            />
          ) : (
            <Owners
              stages={ASSIGN_STAGES.map((s) => {
                const a = o.a[s]
                const person = a ? findPerson(roster, a) : undefined
                return {
                  name: a ? whoName(a) : null,
                  conflict: !!person?.conflict && (s === 'Typing' || s === 'Typing QC'),
                  title: a
                    ? `${stageName(s)}: ${whoName(a)}${person?.conflict && (s === 'Typing' || s === 'Typing QC') ? ' — also set to QC their own typing (self-review, which assignment blocks)' : ''} — open their profile`
                    : `${stageName(s)}: unassigned`,
                  onOpen: a ? () => navigate({ to: '/staff/$personId', params: { personId: a } }) : undefined,
                }
              })}
            />
          ),
        },
        {
          raw: (
            <IconButton size="icon" label={`Quick look at order ${o.id}`} onClick={() => peek(o.id)}>
              <Glyph>
                <path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
                <circle cx="8" cy="8" r="2" />
              </Glyph>
            </IconButton>
          ),
        },
      ],
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `stageName`, `st`, `open` and `peek` are rebuilt each render from `naming`, `statuses` and `navigate`
  }), [base, keysOf, roster, naming, statuses, navigate])

  const parts = [
    ...(stages.length ? [`in ${or(stages.map((c) => st(c)))}`] : []),
    ...(dept !== 'all' ? [`in the ${stageName(dept)} department`] : []),
    ...(staff !== 'all' ? [`with ${whoName(staff)}`] : []),
    ...(clients.length ? [`for ${or(clients)}`] : []),
    ...(products.length ? [`${or(products)} only`] : []),
    ...(dueDate !== 'all' ? [`due ${fmtDate(parseIso(dueDate))}`] : []),
    ...(county !== 'all' ? [`in ${county}`] : []),
    ...(dueWindow !== 'all' ? [`due: ${DUE_WINDOWS.find(([k]) => k === dueWindow)?.[1].toLowerCase() ?? dueWindow}`] : []),
    ...(owner !== 'all' ? [`at ${whoName(owner)}’s stage`] : []),
  ]

  const clearFilters = () => {
    setQuery('')
    setView({ pill: '', q: '', stage: '', cl: '', pr: '', staff: 'all', dept: 'all', due: 'all', co: '', dw: '', own: '' })
  }

  const openWorkload = () =>
    navigate({
      to: '/reports',
      search: staff !== 'all' ? { tab: 'By staff', sw: staff } : { tab: 'By department', dw: dept },
    })

  const withFee = can('pricing')
  const exportOrders = () => {
    const out = downloadCSV(csvName('orders', book.server ? wallNow() : undefined), [
      ['Order', 'Client', 'Product', 'Property', 'County', 'State', 'Stage', `Due (${TZ})`, `Received (${TZ})`, ...(withFee ? ['Fee'] : []), ...STAGES.map((s) => stageName(s))],
      ...base.map((o) => [
        o.id,
        o.cl,
        o.pr,
        o.prop,
        o.co,
        o.st,
        st(o.stt),
        fmtDT(o.due),
        fmtDT(o.recv),
        ...(withFee ? [feeCell(o)] : []),
        ...STAGES.map((s) => (o.a[s] ? whoName(o.a[s]) : '')),
      ]),
    ])
    toast({ title: 'Orders exported', rec: out.name, text: `${out.rows.length - 1} rows.` })
  }

  const pills = ORDER_PILLS.map(([key, label]) => ({ key, label, count: key === 'all' ? base.length : base.filter((o) => keysOf.get(o.id)?.includes(key)).length, urgent: key === 'late' }))
  const boardPills = pills.filter((p) => ['open', 'late', 'soon', 'paused'].includes(p.key))
  const boardPill = boardPills.some((p) => p.key === pill) ? pill : DEFAULT_PILL
  const boardOrders = board ? byDue(base.filter((o) => pillKeys(o).includes(boardPill))) : []
  const pipeline =
    pill === 'done' ? undefined : (
      <StagePipeline
        counts={counts}
        chosen={stages}
        onToggle={(c) => setView({ stage: joined(stages.includes(c) ? stages.filter((x) => x !== c) : [...stages, c]) })}
        onClear={() => setView({ stage: '' })}
      />
    )

  const facets = (
    <>
      {can('all') ? null : (
        <Pill on={owner === me.id} onClick={() => setView({ own: owner === me.id ? 'all' : me.id })}>
          At my stage
        </Pill>
      )}
      <Combobox
        facet
        multi
        label="Client"
        options={uniq(orders.map((o) => o.cl)).map((v) => ({ v, label: v, meta: countOf('cl', v) }))}
        value={clients}
        onChange={(v) => setView({ cl: joined(v) })}
      />
      <Combobox
        facet
        multi
        label="Product"
        options={uniq(orders.map((o) => o.pr)).map((v) => ({ v, label: v, meta: countOf('pr', v) }))}
        value={products}
        onChange={(v) => setView({ pr: joined(v) })}
      />
      {can('all') ? (
        <Combobox
          facet
          search
          label="Assigned to"
          options={roster.filter((s) => s.dep.length).map((s) => [s.id, s.n] as const)}
          value={staff === 'all' ? '' : staff}
          onChange={(v) => setStaff(v || 'all')}
        />
      ) : null}
      <Combobox
        facet
        search
        label="County"
        options={uniq(scope.filter((o) => o.co).map(countyKey))
          .sort((a, b) => a.slice(a.lastIndexOf(',') + 2).localeCompare(b.slice(b.lastIndexOf(',') + 2)) || a.localeCompare(b))
          .map((v) => {
            const st = v.slice(v.lastIndexOf(',') + 2)
            return { v, label: v, group: `${st} · ${US_STATES[st] ?? st}`, meta: countOf('co', v) }
          })}
        value={county === 'all' ? '' : county}
        onChange={(v) => setView({ co: v || 'all' })}
      />
      <Combobox
        facet
        label="Due"
        options={DUE_WINDOWS.map(([k, name]) => [k, name] as const)}
        value={dueWindow === 'all' ? '' : dueWindow}
        onChange={(v) => setView({ dw: v || 'all' })}
      />
      <span data-facet="" data-on={dueDate === 'all' ? undefined : ''}>
        <DatePicker
          bar
          label="Due date"
          zone={TZ}
          className="w-[170px]"
          value={dueDate === 'all' ? null : parseIso(dueDate)}
          onChange={(d) => {
            if (!d || isDate(d)) setDueDate(d ? iso(d) : 'all')
          }}
        />
      </span>
    </>
  )

  return (
    <>
      <PageHead
        title="Orders"
        sub={can('all') ? undefined : book.server ? 'Every order, to follow along. You change only the stages given to you.' : `Only the ${scope.length} order${scope.length === 1 ? '' : 's'} you're on`}
        actions={
          <>
            <Seg label="View" value={board ? 'board' : 'list'} onChange={(v) => setView({ view: v === 'board' ? 'board' : '' })} options={[['list', 'List'], ['board', 'Board']]} />
            <Btn variant="outline" className="max-[639px]:hidden" onClick={exportOrders}>
              Export
            </Btn>
            {mayCreate ? <Btn onClick={() => navigate({ to: '/orders/new' })}>＋ New order</Btn> : null}
          </>
        }
      />

      {book.server && book.unread ? (
        <Banner tone="warning" title="The orders could not be read from the server" margin="0 0 12px">
          Nothing is shown here rather than the seed orders, which are not this company’s. Reload to try again.
        </Banner>
      ) : null}
      {book.server && book.truncated ? (
        <Banner tone="info" title="Showing the newest orders only" margin="0 0 12px">
          The register holds the most recent 1,000 orders; search by order number to reach older ones.
        </Banner>
      ) : null}
      {book.server && book.loading ? <Note top={8}>Loading the orders from the server.</Note> : null}

      {mayReport && (staff !== 'all' || dept !== 'all') ? (
        <Banner tone="info" margin="0 0 12px" action={<Btn onClick={openWorkload}>Workload report</Btn>}>
          Today’s completed and pending, in full.
        </Banner>
      ) : null}

      {board ? (
        <div className="tf-fill">
          <FilterBar
            search={{ label: 'Search order #, property or client', value: query, onChange: askFor }}
            pipeline={pipeline}
            facets={
              <>
                <QuickViews views={boardPills} active={boardPill} onPick={setPill} />
                {facets}
              </>
            }
            summary={filterSummary(boardOrders.length, scope.filter(isOpen).length, 'open orders', boardParts(boardPill, parts))}
            onClear={parts.length || query || pill !== DEFAULT_PILL ? clearFilters : undefined}
          />
          <OrdersBoard orders={boardOrders} onOpen={open} />
        </div>
      ) : (
      <DataTable
        fill
        mobile="cards"
        more={[{ label: 'Export', onSelect: exportOrders }]}
        noun="orders"
        features={{ select: true }}
        min={900}
        density="compact"
        total={scope.length}
        search="Search order #, property or client"
        query={query}
        onQuery={askFor}
        activePill={pill}
        homePill={DEFAULT_PILL}
        onPill={setPill}
        pipeline={pipeline}
        facets={facets}
        parts={parts}
        onClear={parts.length ? clearFilters : undefined}
        pills={pills}
        cols={[
          { l: 'Order', w: 120, card: 'primary' },
          { l: 'Property', w: 140, f: 1.4, card: 'secondary' },
          { l: 'Stage', w: 120, card: 'secondary' },
          { l: 'Due', w: 180, card: 'secondary' },
          { l: 'Owners', w: 160, hideBelow: 'md' },
          { l: '', w: 44, pin: 'end', sort: false, card: 'hide' },
        ]}
        rows={rows}
        page={(Number(view.p) || 1) - 1}
        onPage={(i) => setView({ p: i ? String(i + 1) : '' })}
        emptyText="No orders match this filter."
      />
      )}

      <OrderPeek order={peeked} onClose={() => setView({ peek: '' })} onOpen={open} onAssign={can('assign') ? (id) => navigate({ to: '/orders/$orderId', params: { orderId: id }, search: { tab: 'Assignment' } }) : undefined} />
    </>
  )
}
