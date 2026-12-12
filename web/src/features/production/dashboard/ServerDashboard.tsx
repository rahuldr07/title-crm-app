import { useMemo } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { wallNow } from '@/shared/lib/clock'
import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { useApprovalCount } from '@/domain/approvals/approvalCount'
import { serverLoad } from '@/domain/assignment/loadRows'
import { useServerCapacity } from '@/domain/assignment/useAssignmentServer'
import { useServerNobody } from '@/domain/assignment/useServerNobody'
import { weekdayShort } from '@/domain/attendance/attendance.map'
import { menuFor, whoOf } from '@/domain/auth/menu'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { usd } from '@/domain/clients/clients.map'
import { teamCounts } from '@/domain/orders/desk'
import { useOrderBook } from '@/domain/orders/orderBook'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { useDesk, useFollowsOthers, useTeamOthers } from '@/domain/orders/useDesk'
import { onTimeView, pctText, loadText } from '@/domain/reports/reports.map'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { dayLabel, istDay } from '@/shared/lib/ist'
import { deptLines, needsOf, oldestLate, waitingNote } from './dashboard'
import { Money } from './MoneyGlance'
import { Needs, OverviewHead, WorkCards } from './Overview'

export function ServerDashboard() {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const { me, can } = useSession()
  const book = useReportsBook()
  const orderBook = useOrderBook()
  const late = useOrdersList(useMemo(() => viewQuery('late', { limit: 1 }), []), { queue: false, grows: false, filtered: false })
  const stageName = useStageName()
  const others = useTeamOthers()
  const approvals = useApprovalCount()
  const nobody = useServerNobody().data
  const capacity = useServerCapacity()
  const d = book.dashboard
  const at = wallNow()
  const today = istDay(at)
  const team = useDesk(undefined, useFollowsOthers()).data?.people ?? []
  const available = team.filter((p) => p.state !== 'leave' && p.state !== 'off').length
  const inn = team.filter((p) => p.state === 'working' || p.state === 'idle' || p.state === 'waiting').length
  const sub = `${weekdayShort(today)} ${dayLabel(today)}${team.length ? ` · ${available} of ${team.length} available today · ${inn ? `${inn} checked in now` : 'nobody checked in yet'}` : ''}`
  const head = <OverviewHead sub={sub} add={orderBook.caps.create} />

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

  const urgent = nobody?.urgent ?? 0
  const needs = needsOf({
    late: d.past_due,
    oldestLate: oldestLate(late.rows, stageName, reference),
    nobody: nobody?.orders ?? 0,
    firstCheckpoint: urgent ? `${urgent} cannot wait: a checkpoint is past or within 4 hours.` : undefined,
    approvals,
    look: teamCounts(others, at).look,
    mayPlace: can('assign'),
    mayDecide: menuFor(whoOf(me)).some((g) => g.t.some((t) => t.to === '/approvals')),
    reference,
  })
  const ot = onTimeView(d.on_time)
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
      ? { lines: deptLines(serverLoad(capacity.data), reference) }
      : { lines: [], note: capacity.isPending ? 'Loading workloads.' : 'The workloads could not be read. Reload to try again.' }
  const priced = book.caps.priced

  return (
    <>
      {head}
      {reference ? null : <Needs needs={needs} />}
      <div className={reference ? undefined : 'mt-(--stack)'}>
        <Kpis label="Today">
          <Kpi title="Open orders" value={d.open_orders} detail={`${d.throughput.received_today} ${reference ? 'received' : 'came in'} today`} hint="Open Orders" onClick={() => navigate({ to: '/orders' })} />
          <Kpi
            title="Due in 4 hours"
            value={d.due_within_4h}
            detail={d.at_risk ? `${d.at_risk} at risk of missing their promise` : undefined}
            hint="Open the orders due soon"
            onClick={() => navigate({ to: '/orders', search: { pill: 'due-soon' } })}
          />
          <Kpi
            title="Sent today"
            {...(reference ? { tone: 'ok' as const } : {})}
            value={d.throughput.delivered_today}
            detail={`${d.throughput.delivered_week} this week`}
            hint="Open Orders › Delivered"
            onClick={() => navigate({ to: '/orders', search: { pill: 'delivered' } })}
          />
          <Kpi
            title="On time, 30 days"
            value={pctText(ot.pct)}
            tone={ot.meets === false ? 'warn' : undefined}
            detail={reference ? `Target: ${ot.target}%` : `The target is ${ot.target}%`}
            hint="Open Reports › Turnaround"
            onClick={() => navigate({ to: '/reports', search: { tab: 'Turnaround' } })}
          />
        </Kpis>
      </div>
      <WorkCards needs={needs} stages={stages} waiting={waitingNote(d.waiting?.count ?? 0, [], String)} load={load} />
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
