import type { ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { useClients } from '@/domain/company/clients'
import { usd } from '@/domain/clients/clients.map'
import { useOrders } from '@/domain/orders/orders'
import { billingGlance } from '@/domain/invoices/billing'
import { invoicesNow } from '@/domain/invoices/invoices'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import type { WireDashboard } from '@/domain/reports/reports.api'
import { money } from '@/shared/lib/format'
import { share } from '@/shared/lib/share'

const FIT = 'var(--text-page)'

export function Money({ children }: { children: ReactNode }) {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  return (
    <section>
      <SectionHead action={<LinkButton onClick={() => navigate({ to: '/billing' })}>{reference ? 'Open billing →' : 'Open billing'}</LinkButton>}>Money</SectionHead>
      {children}
    </section>
  )
}

export function BillTiles({ toBill, orders, clients, owed, overdue, late, invoices }: { toBill: string; orders: number; clients: number; owed: string; overdue: string; late: boolean; invoices: number }) {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const owing = () => navigate({ to: '/billing', search: { view: 'owed' } })
  if (reference) {
    return (
      <Kpis label="Money">
        <Kpi
          title="Ready to bill"
          value={toBill}
          valueSize={FIT}
          detail={`${orders.toLocaleString()} order${orders === 1 ? '' : 's'} · ${clients} client${clients === 1 ? '' : 's'}`}
          hint="Open Billing › Unbilled orders"
          onClick={() => navigate({ to: '/billing', search: { view: 'unbilled' } })}
        />
        <Kpi title="Outstanding payments" value={owed} valueSize={FIT} detail="Across all unpaid invoices" hint="Open Billing › Outstanding payments" onClick={owing} />
        <Kpi
          title="Past the payment due date"
          value={overdue}
          valueSize={FIT}
          {...(late ? { tone: 'warn' as const } : {})}
          detail={`${invoices} invoice${invoices === 1 ? '' : 's'}`}
          hint="Open Billing › Outstanding payments"
          onClick={owing}
        />
      </Kpis>
    )
  }
  return (
    <Kpis label="Money" variant="tile">
      <Kpi
        title="Ready to bill"
        value={toBill}
        valueSize={FIT}
        icon="list"
        tint="blue"
        detail={`${orders.toLocaleString()} order${orders === 1 ? '' : 's'} · ${clients} client${clients === 1 ? '' : 's'}`}
        hint="Open Billing › Unbilled orders"
        onClick={() => navigate({ to: '/billing', search: { view: 'unbilled' } })}
      />
      <Kpi title="Outstanding payments" value={owed} valueSize={FIT} icon="list" tint="plain" detail="Across all unpaid invoices" hint="Open Billing › Who owes what" onClick={owing} />
      <Kpi
        title="Past the payment due date"
        value={overdue}
        valueSize={FIT}
        icon="clock"
        tint={late ? 'amber' : 'plain'}
        {...(late ? { tone: 'warn' as const } : {})}
        detail={`${invoices} invoice${invoices === 1 ? '' : 's'}`}
        hint="Open Billing › Who owes what"
        onClick={owing}
      />
    </Kpis>
  )
}

function Figure({ title, value, detail }: { title: string; value: string; detail: string }) {
  return (
    <div className="grid gap-1">
      <span className="text-13 font-semibold text-ink2">{title}</span>
      <span className="text-page font-medium tabular-nums">{value}</span>
      <span className="text-13 text-ink2">{detail}</span>
    </div>
  )
}

type ServerMoney = NonNullable<WireDashboard['money']>

export function OrderValue({ m }: { m: ServerMoney }) {
  const reference = useVariant() === 'reference'
  if (reference) {
    return (
      <Kpis label="Money">
        <Kpi title="Open value" value={usd(m.open_value)} detail="fees on orders still open" />
        <Kpi title="Delivered this week" value={usd(m.delivered_week_value)} detail="fees on orders sent since Monday" />
      </Kpis>
    )
  }
  return (
    <Card>
      <CardHead title="Order value" />
      <CardBody>
        <div className="grid grid-cols-2 gap-4">
          <Figure title="Open orders" value={usd(m.open_value)} detail="fees on orders still open" />
          <Figure title="Sent this week" value={usd(m.delivered_week_value)} detail="since Monday" />
        </div>
      </CardBody>
    </Card>
  )
}

export function BusiestClients({ clients }: { clients: WireDashboard['top_clients'] }) {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const top = Math.max(0, ...clients.map((c) => Number(c.revenue ?? 0)))
  if (reference) {
    return (
      <>
        <SectionHead action={<LinkButton onClick={() => navigate({ to: '/clients' })}>Open clients →</LinkButton>}>Busiest clients · 30 days</SectionHead>
        <Card>
          <List bare>
            {clients.map((c) => (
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
    )
  }
  return (
    <Card>
      <CardHead title="Busiest clients · 30 days" actions={<LinkButton onClick={() => navigate({ to: '/clients' })}>Open clients</LinkButton>} />
      <List bare>
        {clients.map((c) => (
          <ListItem
            key={c.client_id}
            title={c.name}
            detail={`${c.code} · ${c.orders} order${c.orders === 1 ? '' : 's'}`}
            right={c.revenue !== null ? <span className="font-mono tabular-nums">{usd(c.revenue)}</span> : null}
            below={
              c.revenue !== null ? (
                <span className="block h-1 rounded-full bg-surface3">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${share(Number(c.revenue), top)}%` }} />
                </span>
              ) : null
            }
          />
        ))}
      </List>
    </Card>
  )
}

export function MoneyGlance() {
  const clients = useClients()
  const orders = useOrders()
  useInvoiceStore()
  const g = billingGlance(clients, invoicesNow(clients), orders)
  return (
    <Money>
      <BillTiles toBill={money(g.unbilledAmt)} orders={g.unbilled} clients={g.clientsToBill} owed={money(g.outstanding)} overdue={money(g.overdue)} late={g.overdue > 0} invoices={g.overdueInvoices} />
    </Money>
  )
}
