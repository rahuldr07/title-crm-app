import type { ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { LinkButton } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { useClients } from '@/domain/company/clients'
import { useOrders } from '@/domain/orders/orders'
import { billingGlance } from '@/domain/invoices/billing'
import { invoicesNow } from '@/domain/invoices/invoices'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { money } from '@/shared/lib/format'

const FIT = 'var(--text-page)'

export function Money({ children }: { children: ReactNode }) {
  const navigate = useGo()
  return (
    <section>
      <SectionHead action={<LinkButton onClick={() => navigate({ to: '/billing' })}>Open billing →</LinkButton>}>Money</SectionHead>
      {children}
    </section>
  )
}

export function MoneyGlance() {
  const navigate = useGo()
  const clients = useClients()
  const orders = useOrders()
  useInvoiceStore()
  const g = billingGlance(clients, invoicesNow(clients), orders)
  return (
    <Money>
      <Kpis label="Money">
        <Kpi
          title="Ready to bill"
          value={money(g.unbilledAmt)}
          valueSize={FIT}
          detail={`${g.unbilled.toLocaleString()} order${g.unbilled === 1 ? '' : 's'} · ${g.clientsToBill} client${g.clientsToBill === 1 ? '' : 's'}`}
          hint="Open Billing › Unbilled orders"
          onClick={() => navigate({ to: '/billing', search: { view: 'unbilled' } })}
        />
        <Kpi
          title="Outstanding payments"
          value={money(g.outstanding)}
          valueSize={FIT}
          detail="Across all unpaid invoices"
          hint="Open Billing › Outstanding payments"
          onClick={() => navigate({ to: '/billing', search: { view: 'owed' } })}
        />
        <Kpi
          title="Past the payment due date"
          value={money(g.overdue)}
          valueSize={FIT}
          {...(g.overdue ? { tone: 'warn' as const } : {})}
          detail={`${g.overdueInvoices} invoice${g.overdueInvoices === 1 ? '' : 's'}`}
          hint="Open Billing › Outstanding payments"
          onClick={() => navigate({ to: '/billing', search: { view: 'owed' } })}
        />
      </Kpis>
    </Money>
  )
}
