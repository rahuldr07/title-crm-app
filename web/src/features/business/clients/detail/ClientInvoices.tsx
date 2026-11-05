import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Inline } from '@/shared/ui/Layout'
import { balance } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'
import { InvoiceTable } from '@/shared/editors/invoices/InvoiceTable'
import { InvoicePeek } from '@/shared/editors/invoices/InvoicePeek'
import { useInvoiceActions } from '@/shared/editors/invoices/useInvoiceActions'

export function ClientInvoices({ client, invoices, onBilling }: { client: Client; invoices: Invoice[]; onBilling: () => void }) {
  const actions = useInvoiceActions(() => undefined)
  const [openId, setOpenId] = useState<string | null>(null)
  const opened = invoices.find((x) => x.id === openId) ?? null
  const fromPeek = (run: (i: Invoice) => void) => (i: Invoice) => {
    setOpenId(null)
    run(i)
  }
  const pay = (i: Invoice) => actions.takePayment(i)

  return (
    <>
      <Inline gap={8} className="mb-2.5 justify-end">
        <Btn size="sm" variant="outline" onClick={onBilling}>
          Open Invoicing
        </Btn>
        <Btn size="sm" onClick={() => actions.newInvoice(client.n)}>
          New invoice
        </Btn>
      </Inline>
      <InvoiceTable
        oneClient
        rows={invoices}
        clients={[client]}
        onPay={pay}
        onSend={actions.send}
        onOpen={(i) => setOpenId(i.id)}
        total={invoices.length}
        search="Search by invoice or month"
        pills={[
          { key: 'all', label: 'All', count: invoices.length },
          { key: 'owing', label: 'Outstanding', count: invoices.filter((x) => balance(x) > 0).length, urgent: true },
          { key: 'overdue', label: 'Overdue', count: invoices.filter((x) => x.st === 'overdue').length, urgent: true },
          { key: 'paid', label: 'Paid', count: invoices.filter((x) => balance(x) <= 0).length },
        ]}
        emptyText={`Nothing has been invoiced to ${client.n} yet. Raise the first one with New invoice.`}
      />
      <InvoicePeek invoice={opened} clients={[client]} onClose={() => setOpenId(null)} onPay={fromPeek(pay)} onSend={fromPeek(actions.send)} />
    </>
  )
}
