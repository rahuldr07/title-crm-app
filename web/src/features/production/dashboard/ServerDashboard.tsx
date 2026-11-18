import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { now, wallNow } from '@/shared/lib/clock'
import { spanText } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { useStageName } from '@/domain/company/naming'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { usd } from '@/domain/clients/clients.map'
import { useOrders } from '@/domain/orders/orders'
import { stageCounts } from '@/domain/orders/stageCounts'
import { onTimeView, pctText, loadText } from '@/domain/reports/reports.map'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { boardHit, nobodyCount, waitingSummary, type Board } from './dashboard'
import { DashboardBoard } from './DashboardBoard'

export function ServerDashboard() {
  const navigate = useGo()
  const book = useReportsBook()
  const orders = useOrders()
  const stageName = useStageName()
  const [board, setBoard] = useState<Board>('late')
  const [chosen, setChosen] = useState<string[]>([])
  const d = book.dashboard
  const statuses = useStatuses()
  const waiting = d?.waiting?.count ?? orders.filter((o) => boardHit(o, 'waiting')).length
  const oldest = d?.waiting?.oldest_started_at ? Date.parse(d.waiting.oldest_started_at) : NaN
  const longest = Number.isNaN(oldest) ? '' : ` · longest ${spanText(wallNow().getTime() - oldest)}`
  const nobody = nobodyCount(orders, now())

  const counts = stageCounts(orders, (o) => boardHit(o, board))
  const ot = d ? onTimeView(d.on_time) : null
  const pick = (b: Board) => {
    setBoard((was) => (was === b ? 'late' : b))
    setChosen([])
  }

  const unread = book.unread.includes('dashboard')

  return (
    <>
      <PageHead
        band
        title="Dashboard"
        actions={
          <>
            <Btn variant="outline" onClick={() => navigate({ to: '/reports' })}>
              Reports
            </Btn>
            {nobody ? (
              <Btn variant="outline" onClick={() => navigate({ to: '/orders', search: { pill: 'nobody' } })}>
                Nobody on it · {nobody}
              </Btn>
            ) : null}
            <Btn onClick={() => navigate({ to: '/orders/new' })}>New order</Btn>
          </>
        }
        figures={
          d && !unread ? (
            <Kpis strip>
              <Kpi
                title="Past due"
                icon="alert"
                value={d.past_due}
                tone={d.past_due ? 'bad' : undefined}
                detail={d.past_due ? 'client already owed an explanation' : 'nothing overdue'}
                detailTone={d.past_due ? 'bad' : 'ok'}
                hint="Show the orders that are already late"
                pressed={board === 'late'}
                onClick={() => pick('late')}
              />
              <Kpi
                title="Due within 4h"
                icon="clock"
                value={d.due_within_4h}
                tone={d.due_within_4h ? 'warn' : undefined}
                detail={d.at_risk ? `${d.at_risk} at risk of missing their promise` : 'act now to stay on time'}
                detailTone="warn"
                hint="Show the orders with less than four hours left"
                pressed={board === 'soon'}
                onClick={() => pick('soon')}
              />
              <Kpi
                title="Waiting"
                icon="pause"
                value={waiting}
                detail={waiting ? `${waitingSummary(orders, (c) => statusName(c, statuses))}${longest}` : 'nothing waiting'}
                hint="Show what is waiting on someone, by status"
                pressed={board === 'waiting'}
                onClick={() => pick('waiting')}
              />
              <Kpi
                title="Open orders"
                icon="list"
                value={d.open_orders}
                detail={`${d.throughput.received_today} received today`}
                hint="Show everything still moving"
                pressed={board === 'open'}
                onClick={() => pick('open')}
              />
              <Kpi
                title="On time · 30d"
                icon="check"
                value={pctText(ot?.pct ?? null)}
                tone={ot?.meets === false ? 'warn' : undefined}
                detail={ot?.pct === null ? `nothing delivered yet · target ${ot.target}%` : `target ${ot?.target}% · ${ot?.late} late of ${ot?.total}`}
                detailTone={ot?.meets === false ? 'warn' : 'ok'}
                hint="Delivered inside the promise over the last thirty days"
              />
            </Kpis>
          ) : undefined
        }
      />

      {unread || !d ? (
        <Banner tone="danger" title="The dashboard could not be read from the server">
          Reload to try again. The figures below are left out rather than guessed.
        </Banner>
      ) : d.money && book.caps.priced ? (
        <Kpis>
          <Kpi title="Open value" value={usd(d.money.open_value)} detail="fees on orders still open" />
          <Kpi title="Delivered this week" value={usd(d.money.delivered_week_value)} detail="fees on orders sent since Monday" />
        </Kpis>
      ) : null}

      <DashboardBoard
        orders={orders}
        board={board}
        counts={counts}
        chosen={chosen}
        onToggle={(code) => setChosen((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code]))}
        onClear={() => setChosen([])}
      />
      <Note top={8}>
        Tiles from the server; rows from the orders loaded here, so they can differ.
      </Note>

      {d ? (
        <>
          <SectionHead>Today</SectionHead>
          <Kpis>
            <Kpi title="Received" value={d.throughput.received_today} detail={`${d.throughput.received_week} this week`} />
            <Kpi title="Delivered" value={d.throughput.delivered_today} valueTone="ok" detail={`${d.throughput.delivered_week} this week`} />
          </Kpis>

          <SectionHead>Where the work is</SectionHead>
          <Card>
            <CardHead title="Open orders by department" />
            <List>
              {d.department_load.map((x) => (
                <ListItem
                  key={x.department_id}
                  title={stageName(x.code)}
                  detail={loadText(x.open_orders, x.people)}
                  right={<span className={`font-mono tabular-nums ${x.people === 0 && x.open_orders > 0 ? 'text-destructive-strong' : ''}`}>{x.open_orders}</span>}
                />
              ))}
            </List>
          </Card>

          {d.top_clients.length ? (
            <>
              <SectionHead>Busiest clients · 30 days</SectionHead>
              <Card>
                <List>
                  {d.top_clients.map((c) => (
                    <ListItem
                      key={c.client_id}
                      title={c.name}
                      detail={`${c.code} · ${c.orders} order${c.orders === 1 ? '' : 's'}`}
                      right={c.revenue !== null && book.caps.priced ? <span className="font-mono tabular-nums">{usd(c.revenue)}</span> : null}
                    />
                  ))}
                </List>
              </Card>
            </>
          ) : null}
        </>
      ) : null}

      <Note top={12}>
        Server figures, counted in India time. Seed-only panels are hidden while connected.
      </Note>
    </>
  )
}
