import { useMemo } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { RequireCap } from '@/shared/ui/RequireCap'
import { Status } from '@/shared/ui/Chip'
import { openExceptions, useOrders } from '@/domain/orders/orders'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import { useStageName } from '@/domain/company/naming'
import { fmtDate, iso } from '@/shared/lib/format'
import { hueOf } from '@/shared/lib/hue'
import { now } from '@/shared/lib/clock'
import { atRiskCount, openCount, pastDue, useExceptionCount } from '@/domain/orders/orderCounts'
import { stageCounts } from '@/domain/orders/stageCounts'
import { receivedOn } from '@/domain/orders/received'
import { isOpen, orderState } from '@/domain/orders/orderState'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { seedLook } from '@/domain/orders/desk'
import { useSession } from '@/domain/auth/SessionProvider'
import { menuFor, whoOf } from '@/domain/auth/menu'
import { useApprovalCount } from '@/domain/approvals/approvalCount'
import { weekdayShort } from '@/domain/attendance/attendance.map'
import { availOn } from '@/domain/leave/leave'
import { ONTIMETARGET, onTime30 } from '@/domain/orders/metrics'
import { useDeliveries } from '@/shared/hooks/useDeliveries'
import { celebrationsWithin } from '@/domain/people/celebrations'
import { SkeletonValue } from '@/shared/ui/Skeleton'
import { TeamWishes } from '@/shared/ui/Wishes'
import { useStaff } from '@/domain/people/roster'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { checkpointText, deptBars, firstCheckpoint, insidePromise, needsOf, oldestLate, waitingCount, waitingNote } from './dashboard'
import { MoneyGlance } from './MoneyGlance'
import { Needs, OverviewHead, WorkCards } from './Overview'
import { ServerDashboard } from './ServerDashboard'

function Dashboard() {
  const { me, can } = useSession()
  const allStaff = useStaff()
  const navigate = useGo()
  const orders = useOrders()
  const statuses = useStatuses()
  const stageName = useStageName()
  const approvals = useApprovalCount()
  const nobody = useExceptionCount()
  const history = useDeliveries()
  const ot = useMemo(() => onTime30(history.data ?? []), [history.data])

  const staff = useMemo(() => allStaff.filter((p) => p.active !== false), [allStaff])
  const desks = useMemo(() => staff.filter((p) => p.dep.length > 0), [staff])
  const loads = useDayLoads(desks)
  const inn = staff.filter((p) => availOn(p, now()) === 'ok').length
  const look = seedLook(desks.filter((p) => p.id !== me.id), loads, now()).size

  const late = pastDue().length
  const needs = needsOf({
    late,
    oldestLate: oldestLate(orders, stageName),
    nobody,
    firstCheckpoint: checkpointText(firstCheckpoint(openExceptions()), now()),
    approvals,
    look,
    mayPlace: can('assign'),
    mayDecide: menuFor(whoOf(me)).some((g) => g.t.some((t) => t.to === '/approvals')),
  })

  const received = receivedOn(orders, iso(now()))
  const sent = received.filter((o) => orderState(o) === 'done')
  const below = !history.isPending && ot.pct !== null && ot.pct < ONTIMETARGET

  const stages = stageCounts(orders, isOpen, statuses)
    .filter((s) => !s.wait)
    .map((s) => ({
      id: s.code,
      label: <Status code={s.code} />,
      segs: [{ tone: hueOf(statusColour(s.code, statuses)) ?? ('accent' as const), value: s.n }],
      value: s.n,
      valueSub: s.late ? `${s.late} late` : undefined,
    }))
  const depts = deptBars(desks.map((p) => ({ dept: stageName(p.dep[0] ?? ''), load: loads[p.id]?.load ?? 0, target: p.cap, in: availOn(p, now()) === 'ok' })))
  const wishes = celebrationsWithin(allStaff, now(), 7)

  return (
    <>
      <OverviewHead sub={`${weekdayShort(iso(now()))} ${fmtDate(now())} · ${inn} of ${staff.length} people are in`} mayCreate />
      <Needs needs={needs} />
      <div className="mt-6">
        <Kpis label="Today">
          <Kpi title="Open orders" value={openCount()} detail={`${received.length} came in today`} hint="Open Orders" onClick={() => navigate({ to: '/orders' })} />
          <Kpi title="Due in 4 hours" value={atRiskCount()} hint="Open the orders due soon" onClick={() => navigate({ to: '/orders', search: { pill: 'due-soon' } })} />
          <Kpi
            title="Sent today"
            value={sent.length}
            detail={`${insidePromise(sent)} inside the promise`}
            hint="Open the delivered orders"
            onClick={() => navigate({ to: '/orders', search: { pill: 'delivered' } })}
          />
          <Kpi
            title="On time, last 30 days"
            value={history.isPending ? <SkeletonValue /> : ot.pct === null ? '—' : `${ot.pct.toFixed(1)}%`}
            tone={below ? 'warn' : undefined}
            detail={`The target is ${ONTIMETARGET}%`}
            hint="Open Reports › Turnaround"
            onClick={() => navigate({ to: '/reports', search: { tab: 'Turnaround' } })}
          />
        </Kpis>
      </div>
      <WorkCards stages={stages} waiting={waitingNote(waitingCount(orders), orders, (c) => statusName(c, statuses))} load={can('assign') ? { rows: depts } : null} />
      {can('pricing') ? <MoneyGlance /> : null}
      {wishes.length ? <TeamWishes celebrations={wishes} title="Birthdays and anniversaries this week" style={{ marginTop: 'var(--space-6)' }} /> : null}
    </>
  )
}

export default function DashboardRoute() {
  const book = useReportsBook()
  return (
    <RequireCap cap="all">
      <ServerScreen title="Overview" needs={['dashboard.view', 'orders.view']} connected={book.server && !book.loading} server={<ServerDashboard />} seed={<Dashboard />} />
    </RequireCap>
  )
}
