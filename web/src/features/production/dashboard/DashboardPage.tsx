import { useStageName } from '@/domain/company/naming'
import { useMemo, useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Hero, Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { openExceptions, useOrders } from '@/domain/orders/orders'
import { ASSIGN_STAGES } from '@/data/org'
import { fmtDate, fmtTime, iso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { atRiskCount, openCount, pastDue } from '@/domain/orders/orderCounts'
import { stageCounts } from '@/domain/orders/stageCounts'
import { receivedOn } from '@/domain/orders/received'
import { curStageOf } from '@/domain/assignment/sla'
import { isOpen, orderState } from '@/domain/orders/orderState'
import { useClients } from '@/domain/company/clients'
import { useSession } from '@/domain/auth/SessionProvider'
import { ONTIMETARGET, lateByDay, onTime30, whereTheTimeWent, type OnTime } from '@/domain/orders/metrics'
import { useDeliveries } from '@/shared/hooks/useDeliveries'
import { celebrationsWithin } from '@/domain/people/celebrations'
import { Zone } from '@/shared/ui/Zone'
import { SkeletonValue } from '@/shared/ui/Skeleton'
import { Card } from '@/shared/ui/Card'
import { TeamWishes } from '@/shared/ui/Wishes'
import { useStaff } from '@/domain/people/roster'
import { Note } from '@/shared/ui/Layout'
import { boardHit, type Board } from './dashboard'
import { DashboardBoard } from './DashboardBoard'
import { MoneyGlance } from './MoneyGlance'
import { DeliveryColumns } from '@/shared/ui/DeliveryColumns'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { ServerDashboard } from './ServerDashboard'


function onTimeBody(ot: OnTime, stageName: (k: string) => string) {
  if (ot.pct === null) {
    return (
      <Note size="body" margin={0}>
        Nothing has been delivered in the last thirty days, so there is no percentage to state.
      </Note>
    )
  }
  const ranked = whereTheTimeWent(ot.rows)
  const gap = ot.pct - ONTIMETARGET
  return (
    <>
      <List>
        <ListItem
          title="Delivered inside the promise"
          detail="over the last thirty days"
          right={<span className="font-mono tabular-nums text-success-strong">{ot.total - ot.late}</span>}
        />
        <ListItem
          title="Delivered late"
          detail="the client was owed an explanation for each"
          right={<span className={`font-mono tabular-nums ${ot.late ? 'text-destructive-strong' : 'text-success-strong'}`}>{ot.late}</span>}
        />
        <ListItem
          title="Against a target of"
          detail={`${ONTIMETARGET}%`}
          right={<span className={`font-mono tabular-nums ${gap < 0 ? 'text-destructive-strong' : 'text-success-strong'}`}>{gap.toFixed(1)} pts</span>}
        />
      </List>
      {ranked.length ? (
        <>
          <SectionHead>Where the time went</SectionHead>
          <List>
            {ranked.map(([stage, n]) => (
              <ListItem
                key={stage}
                title={stageName(stage)}
                detail="the stage that took longest on a late order"
                right={
                  <span className={`font-mono tabular-nums ${n > ot.late / 3 ? 'text-destructive-strong' : ''}`}>
                    {n} order{n === 1 ? '' : 's'}
                  </span>
                }
              />
            ))}
          </List>
        </>
      ) : null}
      <Note top={12}>
        The percentage is worked out from the deliveries themselves, not stored. If one stage
        dominates the list above, that is a budget or staffing problem rather than a person problem.
      </Note>
    </>
  )
}

function Dashboard() {
  const { can } = useSession()
  const staff = useStaff()
  const { openModal, closeModal } = useUi()
  const navigate = useGo()
  const clients = useClients()
  const [board, setBoard] = useState<Board>('late')
  const [chosen, setChosen] = useState<string[]>([])

  const orders = useOrders()
  const overdue = pastDue()
  const atRisk = atRiskCount()
  const open = openCount()

  const counts = useMemo(() => stageCounts(orders, (o) => boardHit(o, board)), [orders, board])
  const pick = (b: Board) => {
    setBoard((was) => (was === b ? 'late' : b))
    setChosen([])
  }

  const history = useDeliveries()
  const ot = useMemo(() => onTime30(history.data ?? []), [history.data])
  const otLoading = history.isPending
  const lateDays = useMemo(() => lateByDay(history.data ?? [], now(), 14), [history.data])
  const wishes = celebrationsWithin(staff, now(), 7)

  const unassigned = openExceptions().length
  const stageName = useStageName()
  const openOnTime = () =>
    openModal({
      title:
        ot.pct === null
          ? 'On-time delivery'
          : `On time — ${ot.pct.toFixed(1)}% of ${ot.total} deliveries`,
      body: onTimeBody(ot, stageName),
      footer: (
        <>
          {ot.pct === null ? null : (
            <Btn
              variant="outline"
              onClick={() => {
                closeModal()
                navigate({ to: '/reports', search: { tab: 'Turnaround' } })
              }}
            >
              Turnaround report
            </Btn>
          )}
          <Btn onClick={closeModal}>Close</Btn>
        </>
      ),
    })

  const received = receivedOn(orders, iso(now()))
  const delivered = received.filter((o) => orderState(o) === 'done').length
  const moving = received.filter((o) => curStageOf(o)).length
  const movingLate = received.filter((o) => curStageOf(o) && (orderState(o) === 'late' || orderState(o) === 'soon')).length
  const today = new Set(received.map((o) => o.id))
  const earlier = orders.filter((o) => isOpen(o) && !today.has(o.id)).length

  return (
    <>
      <PageHead
        title="Dashboard"
        actions={
          <>
            <Btn variant="outline" onClick={() => navigate({ to: '/reports' })}>
              Reports
            </Btn>
            <Btn onClick={() => navigate({ to: '/orders/new' })}>New order</Btn>
          </>
        }
      />

      <Hero
        eyebrow={
          <>
            Right now · {fmtTime(now())} <Zone z="ET" />
          </>
        }
        title={
          overdue.length
            ? `${overdue.length} ${overdue.length === 1 ? 'order is' : 'orders are'} past due, and ${atRisk} due within 4 hours.`
            : `Nothing is past due, and ${atRisk} due within 4 hours.`
        }
        text={
          overdue[0]
            ? `${clients.find((c) => c.n === overdue[0]?.cl)?.dn ?? overdue[0].cl} is already owed an explanation on ${overdue[0].id}.`
            : 'Every order is inside its deadline.'
        }
      />

      <div className="flex flex-col">
      <Kpis>
        <Kpi
          title="Past due"
          icon="alert"
          value={overdue.length}
          tone={overdue.length ? 'bad' : undefined}
          detail={overdue.length ? 'client already owed an explanation' : 'nothing overdue'}
          detailTone={overdue.length ? 'bad' : 'ok'}
          hint="Show the orders that are already late"
          pressed={board === 'late'}
          onClick={() => pick('late')}
        />
        <Kpi
          title="Due within 4h"
          icon="clock"
          value={atRisk}
          tone={atRisk ? 'warn' : undefined}
          detail="act now to stay on time"
          detailTone="warn"
          hint="Show the orders with less than four hours left"
          pressed={board === 'soon'}
          onClick={() => pick('soon')}
        />
        <Kpi
          title="Open orders"
          icon="list"
          value={open}
          detail={earlier ? `${open - earlier} from today, ${earlier} from earlier days` : `across ${ASSIGN_STAGES.length} stages`}
          hint="Show everything still moving"
          pressed={board === 'open'}
          onClick={() => pick('open')}
        />
        <Kpi
          title="Unassigned"
          icon="swap"
          value={unassigned}
          detail="stages waiting on a person"
          hint="Open Assignment › Exceptions"
          onClick={() => navigate({ to: '/assign', search: { tab: 'Exceptions' } })}
        />
        <Kpi
          title="On time · 30d"
          icon="check"
          value={otLoading ? <SkeletonValue /> : ot.pct === null ? '—' : ot.pct.toFixed(1) + '%'}
          tone={!otLoading && ot.pct !== null && ot.pct < ONTIMETARGET ? 'warn' : undefined}
          detail={`target ${ONTIMETARGET}%`}
          detailTone={ot.pct !== null && ot.pct < ONTIMETARGET ? 'warn' : 'ok'}
          hint="What was late, and where it went over"
          onClick={otLoading ? undefined : openOnTime}
        />
      </Kpis>

      <div className="max-[639px]:-order-1 max-[639px]:mb-4">
        <DashboardBoard
          orders={orders}
          board={board}
          counts={counts}
          chosen={chosen}
          onToggle={(code) => setChosen((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code]))}
          onClear={() => setChosen([])}
        />
      </div>
      </div>

      <div className="mt-6" />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[1100px]:grid-cols-2">
        <div>
          {otLoading ? <Card padded><SkeletonValue /></Card> : <DeliveryColumns title="Late by day, last 14 days" days={lateDays} />}
          <Note top={6}>Sample history — not from the order register. The Today figures below are from the register.</Note>
        </div>
        {wishes.length ? <TeamWishes celebrations={wishes} title="Birthdays and anniversaries this week" /> : null}
      </div>

      {can('pricing') ? <MoneyGlance /> : null}

      <SectionHead>Today</SectionHead>
      <Kpis>
        <Kpi
          title="Received"
          value={received.length}
          detail={
            <>
              {fmtDate(now())} · every client
            </>
          }
          hint="Open the detail"
          onClick={() => navigate({ to: '/reports', search: { tab: 'Received' } })}
        />
        <Kpi
          title="Delivered"
          value={delivered}
          valueTone="ok"
          detail={<>through every department</>}
          hint="Open the detail"
          onClick={() => navigate({ to: '/reports', search: { tab: 'Received', focus: 'done' } })}
        />
        <Kpi
          title="Still moving"
          value={moving}
          {...(movingLate ? { valueTone: 'warn' as const, tone: 'warn' as const } : {})}
          detail={<>of today’s {received.length}, still in the pipeline{movingLate ? `, ${movingLate} late or due soon` : ''}</>}
          hint="Open the detail"
          onClick={() => navigate({ to: '/reports', search: { tab: 'Received', focus: 'wip' } })}
        />
      </Kpis>
    </>
  )
}

export default function DashboardRoute() {
  const book = useReportsBook()
  return (
    <RequireCap cap="all">
      <ServerScreen
        title="Dashboard"
        needs={['dashboard.view', 'orders.view']}
        connected={book.server && !book.loading}
        server={<ServerDashboard />}
        seed={<Dashboard />}
      />
    </RequireCap>
  )
}
