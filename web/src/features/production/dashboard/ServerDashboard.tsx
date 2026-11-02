import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Press } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Due } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Row, Rows } from '@/shared/ui/DetailList'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import { statusKey, usd } from '@/domain/clients/clients.map'
import { useOrders } from '@/domain/orders/orders'
import { orderState } from '@/domain/orders/orderState'
import { onTimeView, pctText, pipelineOf, loadText } from '@/domain/reports/reports.map'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { dashRows } from './dashboard'

export function ServerDashboard() {
  const navigate = useGo()
  const { tenant } = useSession()
  const book = useReportsBook()
  const orders = useOrders()
  const statuses = useStatuses()
  const stageName = useStageName()
  const [pipe, setPipe] = useState<string | null>(null)
  const d = book.dashboard

  const st = (k: string) => statusName(k, statuses)
  const colour = (k: string) => statusColour(k, statuses) ?? 'var(--foreground)'
  const counts = d ? pipelineOf(d) : {}
  const countOf = (key: string): number =>
    Object.entries(counts).reduce((n, [code, c]) => (statusKey(code) === key ? n + c : n), 0)
  const shown = pipe ? orders.filter((o) => o.stt === pipe) : orders.filter((o) => orderState(o) === 'late')
  const ot = d ? onTimeView(d.on_time) : null

  const rows: DataRow[] = dashRows(shown, stageName).map(({ o, kind, sent, age }) => ({
    id: o.id,
    onClick: () => navigate({ to: '/orders/$orderId', params: { orderId: o.id } }),
    c: [
      { v: o.id, mono: true, s: o.cl },
      { v: o.pr },
      { v: o.prop, s: `${o.co}, ${o.st}` },
      { v: st(o.stt), chip: kind },
      { raw: <Due at={o.due} sent={sent} standing={o.srv?.standing} />, sort: +o.due },
      { raw: <div className="v text-small">{age}</div>, sort: age },
    ],
  }))

  const unread = book.unread.includes('dashboard')

  return (
    <>
      <PageHead
        title="Dashboard"
        sub={`Everything live in ${tenant.name} right now.`}
        actions={
          <>
            <Btn variant="outline" onClick={() => navigate({ to: '/reports' })}>
              Reports
            </Btn>
            <Btn onClick={() => navigate({ to: '/orders/new' })}>＋ New order</Btn>
          </>
        }
      />

      {unread || !d ? (
        <Banner kind="d" icon="⚑" title="The dashboard could not be read from the server">
          Reload to try again. The figures below are left out rather than guessed.
        </Banner>
      ) : (
        <>
          <Kpis>
            <Kpi
              title="Past due"
              icon="▲"
              value={d.past_due}
              tone={d.past_due ? 'alert' : undefined}
              detail={d.past_due ? 'client already owed an explanation' : 'nothing overdue'}
              detailTone={d.past_due ? 'bad' : 'ok'}
              chevron
              hint="The orders that are already late"
              onClick={() => navigate({ to: '/orders', search: { pill: 'late' } })}
            />
            <Kpi
              title="Due within 4h"
              icon="◷"
              value={d.due_within_4h}
              tone={d.due_within_4h ? 'warn' : undefined}
              detail={d.at_risk ? `${d.at_risk} at risk of missing their promise` : 'act now to stay on time'}
              detailTone="warn"
              chevron
              hint="The orders with less than four hours left"
              onClick={() => navigate({ to: '/orders', search: { pill: 'soon' } })}
            />
            <Kpi
              title="Open orders"
              icon="☰"
              value={d.open_orders}
              detail={`${d.throughput.received_today} received today`}
              chevron
              hint="Everything still moving"
              onClick={() => navigate({ to: '/orders', search: { pill: 'all' } })}
            />
            <Kpi
              title="On time · 30d"
              icon="✓"
              value={pctText(ot?.pct ?? null)}
              tone={ot?.meets === false ? 'warn' : undefined}
              detail={ot?.pct === null ? `nothing delivered yet · target ${ot.target}%` : `target ${ot?.target}% · ${ot?.late} late of ${ot?.total}`}
              detailTone={ot?.meets === false ? 'warn' : 'ok'}
              hint="Delivered inside the promise over the last thirty days"
            />
          </Kpis>

          {d.money && book.caps.priced ? (
            <Kpis>
              <Kpi title="Open value" value={usd(d.money.open_value)} detail="fees on orders still open" />
              <Kpi title="Delivered this week" value={usd(d.money.delivered_week_value)} detail="fees on orders sent since Monday" />
            </Kpis>
          ) : null}

          <SectionHead>Pipeline — click a stage to filter</SectionHead>
          <div className="pipe">
            {statuses.map(([k]) => {
              const n = countOf(k)
              return (
                <Press
                  key={k}
                  className={`pchip aria-disabled:cursor-not-allowed ${pipe === k ? 'on' : ''}`}
                  aria-pressed={pipe === k}
                  aria-disabled={!n || undefined}
                  label={`${st(k)} ${n}`}
                  onClick={() => {
                    if (n || pipe === k) setPipe(pipe === k ? null : k)
                  }}
                >
                  <span className="dt" style={{ background: colour(k) }} />
                  {st(k)}
                  <span className="n">{n}</span>
                </Press>
              )
            })}
          </div>
        </>
      )}

      <SectionHead>
        {pipe ? `${st(pipe)} — ${shown.length} order${shown.length === 1 ? '' : 's'}` : 'Past due — needs attention first'}
      </SectionHead>

      <DataTable
        numbered
        min={975}
        cols={[
          { l: 'Order', w: 130, f: 0 },
          { l: 'Product', w: 110, f: 0 },
          { l: 'Property', f: 1.4 },
          { l: 'Stage', w: 150, f: 0 },
          { l: 'Due', w: 190, f: 0 },
          { l: 'Age in stage', w: 130, f: 0 },
        ]}
        rows={rows}
        emptyText={
          pipe
            ? `Nothing in ${st(pipe)} right now. Pick another stage above, or click ${st(pipe)} again to go back to the past-due list.`
            : 'Nothing past due — the board is clean. Click a stage above to see what is moving through it.'
        }
      />

      {d ? (
        <>
          <SectionHead>Today</SectionHead>
          <Kpis>
            <Kpi title="Received" value={d.throughput.received_today} detail={`${d.throughput.received_week} this week`} />
            <Kpi title="Delivered" value={<span className="ok">{d.throughput.delivered_today}</span>} detail={`${d.throughput.delivered_week} this week`} />
          </Kpis>

          <SectionHead>Where the work is</SectionHead>
          <Card>
            <CardHead title="Open orders by department" />
            <Rows>
              {d.department_load.map((x) => (
                <Row
                  key={x.department_id}
                  title={stageName(x.code)}
                  detail={loadText(x.open_orders, x.people)}
                  right={<span className={`mono ${x.people === 0 && x.open_orders > 0 ? 'bad' : ''}`}>{x.open_orders}</span>}
                />
              ))}
            </Rows>
          </Card>

          {d.top_clients.length ? (
            <>
              <SectionHead>Busiest clients · 30 days</SectionHead>
              <Card>
                <Rows>
                  {d.top_clients.map((c) => (
                    <Row
                      key={c.client_id}
                      title={c.name}
                      detail={`${c.code} · ${c.orders} order${c.orders === 1 ? '' : 's'}`}
                      right={c.revenue !== null && book.caps.priced ? <span className="mono">{usd(c.revenue)}</span> : null}
                    />
                  ))}
                </Rows>
              </Card>
            </>
          ) : null}
        </>
      ) : null}

      <Note top={12}>
        These figures come from the server, counted in India time for the day and week. The seed-only panels (birthdays, unplaced stages) are not shown while connected.
      </Note>
    </>
  )
}
