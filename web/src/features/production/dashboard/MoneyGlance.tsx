import { useGo } from '@/shared/hooks/useGo'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { useClients } from '@/domain/company/clients'
import { useOrders } from '@/domain/orders/orders'
import { billingGlance } from '@/domain/invoices/billing'
import { invoicesNow } from '@/domain/invoices/invoices'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { money } from '@/shared/lib/format'

const FIT = 'var(--text-3xl)'

export function MoneyGlance() {
  const navigate = useGo()
  const clients = useClients()
  const orders = useOrders()
  useInvoiceStore()
  const g = billingGlance(clients, invoicesNow(clients), orders)
  return (
    <>
      <SectionHead>Billing</SectionHead>
      <Kpis>
        <Kpi
          title="Ready to bill"
          value={money(g.unbilledAmt)}
          valueSize={FIT}
          detail={`${g.unbilled.toLocaleString()} delivered order${g.unbilled === 1 ? '' : 's'} across ${g.clientsToBill} client${g.clientsToBill === 1 ? '' : 's'}`}
          hint="Open Invoicing › To bill"
          onClick={() => navigate({ to: '/billing', search: { tab: 'To bill' } })}
        />
        <Kpi title="Outstanding" value={money(g.outstanding)} valueSize={FIT} detail="issued and not yet paid" hint="Open Invoicing › Ageing" onClick={() => navigate({ to: '/billing', search: { tab: 'Ageing' } })} />
        <Kpi
          title="Overdue"
          value={money(g.overdue)}
          valueSize={FIT}
          {...(g.overdue ? { valueTone: 'warn' as const, tone: 'warn' as const } : {})}
          detail={`${g.overdueInvoices} invoice${g.overdueInvoices === 1 ? '' : 's'} past their terms`}
          hint="Open Invoicing › Ageing"
          onClick={() => navigate({ to: '/billing', search: { tab: 'Ageing' } })}
        />
      </Kpis>
    </>
  )
}
