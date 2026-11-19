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
      <div className="flex flex-wrap items-end justify-between gap-x-3">
        <SectionHead>Money</SectionHead>
        <LinkButton onClick={() => navigate({ to: '/billing' })}>Open Billing</LinkButton>
      </div>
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
          detail={`${g.unbilled.toLocaleString()} order${g.unbilled === 1 ? '' : 's'} sent and not yet invoiced · ${g.clientsToBill} client${g.clientsToBill === 1 ? '' : 's'}`}
          hint="Open Billing › To bill"
          onClick={() => navigate({ to: '/billing', search: { tab: 'To bill' } })}
        />
        <Kpi
          title="Billed, not yet paid"
          value={money(g.outstanding)}
          valueSize={FIT}
          detail="across every open invoice"
          hint="Open Billing › Ageing"
          onClick={() => navigate({ to: '/billing', search: { tab: 'Ageing' } })}
        />
        <Kpi
          title="Past the client’s terms"
          value={money(g.overdue)}
          valueSize={FIT}
          {...(g.overdue ? { tone: 'warn' as const } : {})}
          detail={`${g.overdueInvoices} invoice${g.overdueInvoices === 1 ? '' : 's'}`}
          hint="Open Billing › Ageing"
          onClick={() => navigate({ to: '/billing', search: { tab: 'Ageing' } })}
        />
      </Kpis>
    </Money>
  )
}
