import { wallNow } from '@/shared/lib/clock'
import { feeCell } from '@/domain/orders/orderFee'
import { useStageName } from '@/domain/company/naming'
import { useEffect, useState } from 'react'
import { OrderPeek } from './OrderPeek'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Owners } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Due, Status } from '@/shared/ui/Chip'
import { PageHead } from '@/shared/ui/PageHead'
import { Combobox } from '@/shared/ui/Combobox'
import { DatePicker } from '@/shared/ui/DatePicker'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { StagePipeline } from '@/shared/ui/FilterBar'
import { stageCounts } from '@/domain/orders/stageCounts'
import { DUE_WINDOWS, countyKey, facetOk, matchesQuery, ownerOf, searchText, stateOf, viewOk, type OrdersFilter, type Skip } from '@/domain/orders/ordersFilter'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { rememberOrdersView, type OrdersView } from './ordersView'
import { ordersFor, useOrders } from '@/domain/orders/orders'
import { STAGES } from '@/data/org'
import { US_STATES } from '@/data/catalog'
import { TZ, fmtDT, fmtDate, isDate, iso, parseIso } from '@/shared/lib/format'
import { SOON_HOURS } from '@/shared/lib/due'
import { type OrderState, deliveryOf } from '@/domain/orders/orderState'
import { routeNeeds } from '@/domain/auth/permissions'
import { hh, orderAtRisk, orderPlan } from '@/domain/assignment/sla'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { whoName, useStaff, findPerson } from '@/domain/people/roster'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { Note } from '@/shared/ui/Layout'
import { useOrderBook } from '@/domain/orders/orderBook'
import { blockedBy } from '@/shared/lib/buttonProps'

const uniq = (xs: string[]) => [...new Set(xs)].sort()

const list = (s: string | undefined): string[] => (s ? s.split(',') : [])
const joined = (xs: string[]): string => xs.join(',')
const or = (xs: string[]): string => xs.join(' or ')

export default function Orders() {
  const roster = useStaff()
  const statuses = useStatuses()
  const stageName = useStageName()
  const st = (k: string) => statusName(k, statuses)
  const { me, tenant, can } = useSession()
  const { toast } = useUi()
  const navigate = useGo()

  const view = useSearch({ from: '/orders' })
  const pill = view.pill ?? 'all'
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
  const window = view.dw ?? 'all'
  const owner = view.own ?? 'all'

  useEffect(() => rememberOrdersView(view), [view])

  const setView = (patch: OrdersView) => {
    const next = Object.fromEntries(
      Object.entries({ ...view, ...patch }).filter(([, v]) => v && v !== 'all'),
    ) as OrdersView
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
  const scope = ordersFor(me, orders)

  const filter: OrdersFilter = { stages, clients, products, dept, staff, due: dueDate, county, window, owner, pill, query }
  const base = scope.filter((o) => facetOk(o, filter) && matchesQuery(o, query))
  const inState = (k: OrderState | 'risk') => base.filter((o) => stateOf(o) === k).length
  const counts = stageCounts(scope, (o) => facetOk(o, filter, 'stage') && viewOk(o, filter))
  const countOf = (skip: Skip, v: string) =>
    String(
      scope.filter((o) => (skip === 'co' ? countyKey(o) : o[skip === 'cl' ? 'cl' : 'pr']) === v && facetOk(o, filter, skip) && viewOk(o, filter)).length,
    )
  const peeked = view.peek ? scope.find((o) => o.id === view.peek) : undefined
  const open = (id: string) => navigate({ to: '/orders/$orderId', params: { orderId: id } })

  const rows: DataRow[] = base.map((o) => {
    const plan = o.srv ? null : orderPlan(o)
    return {
      id: o.id,
      k: stateOf(o),
      onClick: () => open(o.id),
      label: `Open order ${o.id}`,
      search: searchText(o),
      c: [
        {
          raw: (
            <LinkButton className="font-mono tabular-nums" label={`Peek at order ${o.id}`} onClick={() => setView({ peek: o.id })}>
              {o.id}
            </LinkButton>
          ),
          sort: o.id,
          s: o.cl,
        },
        { v: o.pr },
        { v: o.prop, s: [o.co, o.st].filter(Boolean).join(', ') },
        { raw: <Status code={o.stt} />, sort: st(o.stt) },
        {
          raw: (
            <>
              <Due at={o.due} sent={deliveryOf(o)} standing={o.srv?.standing} zone="ET" />
              {o.srv ? (
                o.srv.slaStanding === 'at_risk' ? <div className="tf-cell-sub text-warn">at risk of missing its deadline</div> : null
              ) : plan && orderAtRisk(o) ? (
                <div className="tf-cell-sub text-bad">short {hh(plan.short)} for the stages left</div>
              ) : plan?.behind ? (
                <div className="tf-cell-sub text-warn">
                  behind its {stageName(plan?.rows.find((r) => r.behind)?.stage ?? '')} checkpoint
                </div>
              ) : null}
            </>
          ),
        },
        {
          raw: o.srv ? (
            <span className="tf-muted text-label">not on the server yet</span>
          ) : (
            <Owners
              stages={STAGES.map((s) => {
                const a = o.a[s]
                const person = a ? findPerson(roster, a) : undefined
                return {
                  name: a ? whoName(a) : null,
                  conflict: !!person?.conflict && (s === 'Typing' || s === 'Typing QC'),
                  title: a ? `${stageName(s)}: ${whoName(a)} — open their profile` : `${stageName(s)}: unassigned`,
                  onOpen: a ? () => navigate({ to: '/staff/$personId', params: { personId: a } }) : undefined,
                }
              })}
            />
          ),
        },
      ],
    }
  })

  const parts = [
    ...(stages.length ? [`in ${or(stages.map((c) => st(c)))}`] : []),
    ...(dept !== 'all' ? [`in the ${stageName(dept)} department`] : []),
    ...(staff !== 'all' ? [`with ${whoName(staff)}`] : []),
    ...(clients.length ? [`for ${or(clients)}`] : []),
    ...(products.length ? [`${or(products)} only`] : []),
    ...(dueDate !== 'all' ? [`due ${fmtDate(parseIso(dueDate))}`] : []),
    ...(county !== 'all' ? [`in ${county}`] : []),
    ...(window !== 'all' ? [`due: ${DUE_WINDOWS.find(([k]) => k === window)?.[1].toLowerCase() ?? window}`] : []),
    ...(owner !== 'all' ? [`at ${whoName(owner)}’s stage`] : []),
  ]

  const clearFilters = () => {
    setQuery('')
    setView({ pill: 'all', q: '', stage: '', cl: '', pr: '', staff: 'all', dept: 'all', due: 'all', co: '', dw: '', own: '' })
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

  const facets = (
    <>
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
        <>
          <Combobox
            facet
            label="Department"
            options={STAGES.map((v) => [v, stageName(v)] as const)}
            value={dept === 'all' ? '' : dept}
            onChange={(v) =>
              setView({
                dept: v || 'all',
                ...(v && staff !== 'all' && !findPerson(roster, staff)?.dep.includes(v) ? { staff: 'all' } : {}),
              })
            }
          />
          <Combobox
            facet
            search
            label="Staff"
            options={roster.filter((s) => s.dep.length && (dept === 'all' || s.dep.includes(dept))).map((s) => [s.id, s.n] as const)}
            value={staff === 'all' ? '' : staff}
            onChange={(v) => setStaff(v || 'all')}
          />
          <Combobox
            facet
            search
            label="Stage owner"
            options={uniq(scope.map(ownerOf).filter((x): x is string => !!x)).map((id) => [id, whoName(id)] as const)}
            value={owner === 'all' ? '' : owner}
            onChange={(v) => setView({ own: v || 'all' })}
          />
        </>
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
        value={window === 'all' ? '' : window}
        onChange={(v) => setView({ dw: v || 'all' })}
      />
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
    </>
  )

  return (
    <>
      <PageHead
        title="Orders"
        sub={
          can('all')
            ? `Every order in ${tenant.name}. One owner per stage — the dashed circles are nobody.`
            : `The ${scope.length} order${scope.length === 1 ? '' : 's'} you are on. Your account cannot see the rest, which is the point of the permission — not a limitation of the screen.`
        }
        actions={
          <>
            <Btn variant="outline" {...blockedBy(!can('export') && 'Exporting needs the “export” capability. Ask a company admin to grant it.')} onClick={exportOrders}>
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
          For the completed-and-pending breakdown across today’s whole intake, open the workload report.
        </Banner>
      ) : null}

      <DataTable
        noun="orders"
        min={1080}
        density="compact"
        total={scope.length}
        search="Search order #, property or client"
        query={query}
        onQuery={askFor}
        activePill={pill}
        onPill={setPill}
        pipeline={
          pill === 'done' ? undefined : (
            <StagePipeline
              counts={counts}
              chosen={stages}
              onToggle={(c) => setView({ stage: joined(stages.includes(c) ? stages.filter((x) => x !== c) : [...stages, c]) })}
            />
          )
        }
        facets={facets}
        parts={parts}
        onClear={parts.length ? clearFilters : undefined}
        pills={[
          { key: 'all', label: 'All', count: base.length },
          { key: 'late', label: 'Past due', count: inState('late'), urgent: true },
          { key: 'soon', label: `Due < ${SOON_HOURS}h`, count: inState('soon'), urgent: true },
          { key: 'risk', label: 'At risk', count: inState('risk'), urgent: true },
          { key: 'open', label: 'On track', count: inState('open') },
          { key: 'done', label: 'Delivered', count: inState('done') },
        ]}
        cols={[
          { l: 'Order', w: 120 },
          { l: 'Product', w: 95 },
          { l: 'Property', w: 190, f: 1.4 },
          { l: 'Stage', w: 120 },
          { l: 'Due', w: 180 },
          { l: `Stage owners, ${stageName('Search')} → ${stageName('RTS')}`, w: 190 },
        ]}
        rows={rows}
        numbered
        emptyText="No orders match this filter."
      />

      <OrderPeek order={peeked} onClose={() => setView({ peek: '' })} onOpen={open} />

      <Note top={12}>
        A red ring on an avatar means the same person is set to both type and QC that order —{' '}
        <b>self-review</b>. Assignment blocks it; see Quality.
      </Note>
    </>
  )
}
