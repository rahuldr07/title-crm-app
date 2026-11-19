import { useGo } from '@/shared/hooks/useGo'
import { wallNow } from '@/shared/lib/clock'
import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { useApprovalCount } from '@/domain/approvals/approvalCount'
import { STAGE_LABEL, type WireStageCode } from '@/domain/assignment/assignment.api'
import { useServerCapacity, useServerExceptions } from '@/domain/assignment/useAssignmentServer'
import { weekdayShort } from '@/domain/attendance/attendance.map'
import { menuFor, whoOf } from '@/domain/auth/menu'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { usd } from '@/domain/clients/clients.map'
import { teamCounts } from '@/domain/orders/desk'
import { useOrderBook } from '@/domain/orders/orderBook'
import { useOrders } from '@/domain/orders/orders'
import { etWall } from '@/domain/orders/orders.map'
import { useTeamOthers } from '@/domain/orders/useDesk'
import { onTimeView, pctText, loadText } from '@/domain/reports/reports.map'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { dayLabel, istDay } from '@/shared/lib/ist'
import { checkpointText, deptBars, needsOf, oldestLate, waitingCount, waitingNote } from './dashboard'
import { Money } from './MoneyGlance'
import { Needs, OverviewHead, WorkCards } from './Overview'

export function ServerDashboard() {
  const navigate = useGo()
  const { me, can } = useSession()
  const book = useReportsBook()
  const orderBook = useOrderBook()
  const orders = useOrders()
  const stageName = useStageName()
  const statuses = useStatuses()
  const others = useTeamOthers()
  const approvals = useApprovalCount()
  const exceptions = useServerExceptions()
  const capacity = useServerCapacity()
  const d = book.dashboard
  const at = wallNow()
  const today = istDay(at)
  const inn = others.filter((p) => p.state !== 'off' && p.state !== 'leave').length
  const sub = `${weekdayShort(today)} ${dayLabel(today)}${others.length ? ` · ${inn} of ${others.length} people are in` : ''}`
  const head = <OverviewHead sub={sub} mayCreate={orderBook.caps.create} />

  if (!d || book.unread.includes('dashboard')) {
    return (
      <>
        {head}
        <Banner tone="danger" title="The overview could not be read from the server">
          Reload to try again. The figures are left out rather than guessed.
        </Banner>
      </>
    )
  }

  const first = (exceptions.data?.groups ?? []).flatMap((g) => g.stages.flatMap((s) => s.checkpoint_at ?? [])).sort()[0]
  const needs = needsOf({
    late: d.past_due,
    oldestLate: oldestLate(orders, stageName),
    nobody: exceptions.data?.total ?? 0,
    firstCheckpoint: checkpointText(first ? etWall(first) : undefined, etWall(at.toISOString())),
    approvals,
    look: teamCounts(others, at).look,
    mayPlace: can('assign'),
    mayDecide: menuFor(whoOf(me)).some((g) => g.t.some((t) => t.to === '/approvals')),
  })
  const ot = onTimeView(d.on_time)
  const waiting = d.waiting?.count ?? waitingCount(orders)
  const stages = d.department_load.map((x) => ({
    id: x.department_id,
    label: stageName(x.code),
    sub: loadText(x.open_orders, x.people),
    segs: [{ tone: 'accent' as const, value: x.open_orders }],
    value: x.open_orders,
  }))
  const load = !can('assign')
    ? null
    : capacity.data
      ? { rows: deptBars(capacity.data.people.map((p) => ({ dept: STAGE_LABEL[p.departments[0] as WireStageCode] ?? p.departments[0] ?? 'No department', load: p.load, target: p.target, in: p.available }))) }
      : { rows: [], note: capacity.isPending ? 'Loading workloads.' : 'The workloads could not be read. Reload to try again.' }
  const priced = book.caps.priced

  return (
    <>
      {head}
      <Needs needs={needs} />
      <div className="mt-6">
        <Kpis label="Today">
          <Kpi title="Open orders" value={d.open_orders} detail={`${d.throughput.received_today} came in today`} hint="Open Orders" onClick={() => navigate({ to: '/orders' })} />
          <Kpi
            title="Due in 4 hours"
            value={d.due_within_4h}
            detail={d.at_risk ? `${d.at_risk} at risk of missing their promise` : undefined}
            hint="Open the orders due soon"
            onClick={() => navigate({ to: '/orders', search: { pill: 'due-soon' } })}
          />
          <Kpi
            title="Sent today"
            value={d.throughput.delivered_today}
            detail={`${d.throughput.delivered_week} this week`}
            hint="Open the delivered orders"
            onClick={() => navigate({ to: '/orders', search: { pill: 'delivered' } })}
          />
          <Kpi
            title="On time, last 30 days"
            value={pctText(ot.pct)}
            tone={ot.meets === false ? 'warn' : undefined}
            detail={`The target is ${ot.target}%`}
            hint="Open Reports › Turnaround"
            onClick={() => navigate({ to: '/reports', search: { tab: 'Turnaround' } })}
          />
        </Kpis>
      </div>
      <WorkCards stages={stages} waiting={waitingNote(waiting, orders, (c) => statusName(c, statuses))} load={load} />
      {priced && (d.money || d.top_clients.length) ? (
        <Money>
          {d.money ? (
            <Kpis label="Money">
              <Kpi title="Open value" value={usd(d.money.open_value)} detail="fees on orders still open" />
              <Kpi title="Delivered this week" value={usd(d.money.delivered_week_value)} detail="fees on orders sent since Monday" />
            </Kpis>
          ) : null}
          {d.top_clients.length ? (
            <>
              <SectionHead>Busiest clients · 30 days</SectionHead>
              <Card>
                <List bare>
                  {d.top_clients.map((c) => (
                    <ListItem
                      key={c.client_id}
                      title={c.name}
                      detail={`${c.code} · ${c.orders} order${c.orders === 1 ? '' : 's'}`}
                      right={c.revenue !== null ? <span className="font-mono tabular-nums">{usd(c.revenue)}</span> : null}
                    />
                  ))}
                </List>
              </Card>
            </>
          ) : null}
        </Money>
      ) : null}
    </>
  )
}
