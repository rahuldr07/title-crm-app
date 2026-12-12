import { useMemo } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { wallNow } from '@/shared/lib/clock'
import { Banner } from '@/shared/ui/Banner'
import { Status } from '@/shared/ui/Chip'
import { Kpi, Kpis, type KpiIcon } from '@/shared/ui/Kpi'
import { useApprovalCount } from '@/domain/approvals/approvalCount'
import { useServerCapacity } from '@/domain/assignment/useAssignmentServer'
import { useServerNobody } from '@/domain/assignment/useServerNobody'
import { weekdayShort } from '@/domain/attendance/attendance.map'
import { menuFor, whoOf } from '@/domain/auth/menu'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { statusKey, usd } from '@/domain/clients/clients.map'
import { loadText } from '@/domain/assignment/loadRows'
import { teamCounts } from '@/domain/orders/desk'
import { useOrderBook } from '@/domain/orders/orderBook'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { useDesk, useFollowsOthers, useTeamOthers } from '@/domain/orders/useDesk'
import { onTimeView, pctText } from '@/domain/reports/reports.map'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { dayLabel, istDay } from '@/shared/lib/ist'
import { celebrationsWithin } from '@/domain/people/celebrations'
import { useStaff } from '@/domain/people/roster'
import { useStaffBook } from '@/domain/people/staffBook'
import { needsOf, oldestLate, serverWork, waitingNote } from './dashboard'
import { BillTiles, BusiestClients, Money, OrderValue } from './MoneyGlance'
import { Anniversaries, OverviewHead, WorkCards } from './Overview'

export function ServerDashboard() {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const tile = (icon: KpiIcon, tint: 'blue' | 'plain' | 'green' | 'amber') => (reference ? {} : { icon, tint })
  const { me, can } = useSession()
  const book = useReportsBook()
  const orderBook = useOrderBook()
  const late = useOrdersList(useMemo(() => viewQuery('late', { limit: 1 }), []), { queue: false, grows: false, filtered: false })
  const stageName = useStageName()
  const others = useTeamOthers()
  const approvals = useApprovalCount()
  const nobody = useServerNobody().data
  const capacity = useServerCapacity()
  const staffBook = useStaffBook()
  const staff = useStaff()
  const d = book.dashboard
  const at = wallNow()
  const today = istDay(at)
  const team = useDesk(undefined, useFollowsOthers()).data?.people ?? []
  const available = team.filter((p) => p.state !== 'leave' && p.state !== 'off').length
  const inn = team.filter((p) => p.state === 'working' || p.state === 'idle' || p.state === 'waiting').length
  const sub = `${weekdayShort(today)} ${dayLabel(today)}${team.length ? ` · ${available} of ${team.length} available today · ${inn ? `${inn} checked in now` : 'nobody checked in yet'}` : ''}`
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

  const urgent = nobody?.urgent ?? 0
  const needs = needsOf({
    late: d.past_due,
    oldestLate: oldestLate(late.rows, stageName, reference),
    nobody: nobody?.orders ?? 0,
    give: d.to_give_out ?? 0,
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
    label: reference ? stageName(x.code) : <Status code={statusKey(x.code)} name={x.name} />,
    ...(reference ? { sub: loadText(x.open_orders, x.people) } : {}),
    segs: [{ tone: 'accent' as const, value: x.open_orders }],
    value: x.open_orders,
    valueSub: x.late_orders ? `${x.late_orders} late` : undefined,
  }))
  const load = !can('assign')
    ? null
    : capacity.data
      ? { lines: serverWork(d.department_load, capacity.data, (c) => staffBook.wireDepartments.find((w) => w.code === c)?.name ?? stageName(c)) }
      : { lines: [], note: capacity.isPending ? 'Loading workloads.' : 'The workloads could not be read. Reload to try again.' }
  const priced = book.caps.priced
  const bill = d.money?.billing
  const wishes = staffBook.server && staffBook.caps.viewStaff && !staffBook.unread.includes('staff') ? celebrationsWithin(staff, at, 7).filter((c) => c.kind === 'anniversary') : []

  return (
    <>
      {head}
      <div className={reference ? undefined : 'mt-(--stack)'}>
        <Kpis label="Today" {...(reference ? {} : { variant: 'tile' as const })}>
          <Kpi title="Open orders" value={d.open_orders} {...tile('list', 'blue')} detail={`${d.throughput.received_today} received today`} hint="Open Orders" onClick={() => navigate({ to: '/orders' })} />
          <Kpi
            title="Due in 4 hours"
            value={d.due_within_4h}
            {...tile('clock', 'plain')}
            detail={d.at_risk ? `${d.at_risk} at risk of missing their promise` : undefined}
            hint="Open the orders due soon"
            onClick={() => navigate({ to: '/orders', search: { pill: 'due-soon' } })}
          />
          <Kpi
            title="Sent today"
            {...(reference ? { tone: 'ok' as const } : tile('check', 'green'))}
            value={d.throughput.delivered_today}
            detail={`${d.throughput.delivered_week} this week`}
            hint="Open Orders › Delivered"
            onClick={() => navigate({ to: '/orders', search: { pill: 'delivered' } })}
          />
          <Kpi
            title="On time, 30 days"
            value={pctText(ot.pct)}
            {...tile('target', 'amber')}
            tone={ot.meets === false ? 'warn' : undefined}
            detail={`Target: ${ot.target}%`}
            hint="Open Reports › Turnaround"
            onClick={() => navigate({ to: '/reports', search: { tab: 'Turnaround' } })}
          />
        </Kpis>
      </div>
      <WorkCards needs={needs} stages={stages} waiting={waitingNote(d.waiting?.count ?? 0, [], String)} load={load} />
      {priced && (d.money || d.top_clients.length) ? (
        <Money>
          {bill ? (
            <BillTiles
              toBill={usd(bill.unbilled_amount)}
              orders={bill.unbilled_orders}
              clients={bill.clients_to_bill}
              owed={usd(bill.owed)}
              overdue={usd(bill.overdue)}
              late={Number(bill.overdue) > 0}
              invoices={bill.overdue_invoices}
            />
          ) : null}
          {reference ? (
            <>
              {d.money ? <div className={bill ? 'mt-(--stack)' : undefined}><OrderValue m={d.money} /></div> : null}
              {d.top_clients.length ? <BusiestClients clients={d.top_clients} /> : null}
            </>
          ) : (
            <div className="mt-(--stack) grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[1080px]:grid-cols-2">
              {d.money ? <OrderValue m={d.money} /> : null}
              {d.top_clients.length ? <BusiestClients clients={d.top_clients} /> : null}
            </div>
          )}
        </Money>
      ) : null}
      <Anniversaries wishes={wishes} title="Work anniversaries this week" />
    </>
  )
}
