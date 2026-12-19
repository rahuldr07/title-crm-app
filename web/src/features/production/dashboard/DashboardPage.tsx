import { useMemo } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { Kpi, Kpis, type KpiIcon } from '@/shared/ui/Kpi'
import { RequireCap } from '@/shared/ui/RequireCap'
import { Status } from '@/shared/ui/Chip'
import { openExceptions, useOrders, type EditedOrder } from '@/domain/orders/orders'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import { useStageName } from '@/domain/company/naming'
import { fmtDate, iso } from '@/shared/lib/format'
import { hueOf } from '@/shared/lib/hue'
import { now } from '@/shared/lib/clock'
import { atRiskCount, openCount, pastDue, useExceptionCount } from '@/domain/orders/orderCounts'
import { boardCounts } from '@/domain/orders/stageCounts'
import { receivedOn } from '@/domain/orders/received'
import { dueMeta, isOpen, orderState } from '@/domain/orders/orderState'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { seedLook } from '@/domain/orders/desk'
import { useSession } from '@/domain/auth/SessionProvider'
import { menuFor, whoOf } from '@/domain/auth/menu'
import { useApprovalCount } from '@/domain/approvals/approvalCount'
import { weekdayShort } from '@/domain/attendance/attendance.map'
import { headcount, teamOf } from '@/domain/attendance/presence'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { unplacedOrders } from '@/domain/orders/unplaced'
import { ONTIMETARGET, onTime30 } from '@/domain/orders/metrics'
import { useDeliveries } from '@/shared/hooks/useDeliveries'
import { celebrationsWithin } from '@/domain/people/celebrations'
import { SkeletonValue } from '@/shared/ui/Skeleton'
import { useStaff } from '@/domain/people/roster'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { deptLines, insidePromise, worstUnplaced, needsOf, oldestLate, sentOn, waitingCount, waitingNote } from './dashboard'
import { seedLoad } from '@/domain/assignment/loadRows'
import { MoneyGlance } from './MoneyGlance'
import { Anniversaries, OverviewHead, WorkCards } from './Overview'
import { ServerDashboard } from './ServerDashboard'

const soonest = (orders: readonly EditedOrder[]): EditedOrder | undefined => orders.filter((o) => orderState(o) === 'soon').sort((a, b) => +a.due - +b.due)[0]

function Dashboard() {
  const { me, can } = useSession()
  const allStaff = useStaff()
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const tile = (icon: KpiIcon, tint: 'blue' | 'plain' | 'green' | 'amber') => (reference ? {} : { icon, tint })
  const orders = useOrders()
  const statuses = useStatuses()
  const stageName = useStageName()
  const approvals = useApprovalCount()
  useExceptionCount()
  const { markOf } = useTimeclock()
  const history = useDeliveries()
  const ot = useMemo(() => onTime30(history.data ?? []), [history.data])

  const desks = useMemo(() => teamOf(allStaff), [allStaff])
  const loads = useDayLoads(desks)
  const heads = headcount(desks, now(), markOf)
  const look = seedLook(desks.filter((p) => p.id !== me.id), loads, now()).size
  const unplaced = unplacedOrders(openExceptions(), now())
  const startNow = unplaced.filter((u) => u.startNow)

  const late = pastDue().length
  const needs = needsOf({
    late,
    oldestLate: oldestLate(orders, stageName, reference),
    nobody: startNow.length,
    firstCheckpoint: worstUnplaced(unplaced, now(), stageName),
    approvals,
    look,
    mayPlace: can('assign'),
    mayDecide: menuFor(whoOf(me)).some((g) => g.t.some((t) => t.to === '/approvals')),
    reference,
  })

  const received = receivedOn(orders, iso(now()))
  const sent = sentOn(orders, iso(now()))
  const below = !history.isPending && ot.pct !== null && ot.pct < ONTIMETARGET

  const soon = soonest(orders)
  const stages = boardCounts(orders, isOpen, statuses)
    .filter((s) => !s.wait)
    .map((s) => ({
      id: s.code,
      label: <Status code={s.code} />,
      segs: [{ tone: hueOf(statusColour(s.code, statuses)) ?? ('accent' as const), value: s.n }],
      value: s.n,
      valueSub: s.late ? `${s.late} late` : undefined,
    }))
  const depts = deptLines(seedLoad(desks, loads, now()))
  const wishes = celebrationsWithin(allStaff, now(), 7)

  return (
    <>
      <OverviewHead sub={`${weekdayShort(iso(now()))} ${fmtDate(now())} · ${heads.available} of ${heads.team} available today · ${heads.checkedIn ? `${heads.checkedIn} checked in now` : 'nobody checked in yet'}`} mayCreate />
      <div className={reference ? undefined : 'mt-(--stack)'}>
        <Kpis label="Today" {...(reference ? {} : { variant: 'tile' as const })}>
          <Kpi title="Open orders" value={openCount()} {...tile('list', 'blue')} detail={`${received.length} received today`} hint="Open Orders" onClick={() => navigate({ to: '/orders' })} />
          <Kpi title="Due in 4 hours" value={atRiskCount()} {...tile('clock', 'plain')} detail={soon ? `${soon.id}, due ${dueMeta(soon.due).rel}` : 'Nothing due that soon'} hint="Open the orders due soon" onClick={() => navigate({ to: '/orders', search: { pill: 'due-soon' } })} />
          <Kpi
            title="Sent today"
            {...(reference ? { tone: 'ok' as const } : tile('check', 'green'))}
            value={sent.length}
            detail={`${insidePromise(sent)} ${reference ? 'sent on time' : 'inside the promise'}`}
            hint="Open Orders › Delivered"
            onClick={() => navigate({ to: '/orders', search: { pill: 'delivered' } })}
          />
          <Kpi
            title="On time, 30 days"
            value={history.isPending ? <SkeletonValue /> : ot.pct === null ? '—' : `${ot.pct.toFixed(1)}%`}
            {...tile('target', 'amber')}
            tone={below ? 'warn' : undefined}
            detail={`Target: ${ONTIMETARGET}%`}
            hint="Open Reports › Turnaround"
            onClick={() => navigate({ to: '/reports', search: { tab: 'Turnaround' } })}
          />
        </Kpis>
      </div>
      <WorkCards needs={needs} stages={stages} waiting={waitingNote(waitingCount(orders), orders, (c) => statusName(c, statuses))} load={can('assign') ? { lines: depts } : null} />
      {can('pricing') ? <MoneyGlance /> : null}
      <Anniversaries wishes={wishes} title={reference ? 'Birthdays & work anniversaries this week' : 'Birthdays and anniversaries this week'} />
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
