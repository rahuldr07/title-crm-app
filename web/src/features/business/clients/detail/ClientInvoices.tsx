import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { useState } from 'react'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Inline } from '@/shared/ui/Layout'
import { Zone } from '@/shared/ui/Zone'
import { ISTATUS } from '@/data/business'
import { balance, dueOn } from '@/domain/invoices/invoices'
import { dueMeta } from '@/domain/orders/orderState'
import { fmtDate, labelOf, money } from '@/shared/lib/format'
import type { Client, Invoice } from '@/data/types'
import { InvoiceAction } from '@/shared/editors/invoices/InvoiceTable'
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
  const rows: DataRow[] = invoices.map((x) => {
    const bal = balance(x)
    const [label, kind] = labelOf(ISTATUS, x.st)
    const due = dueOn(x, client.terms)
    const { tone, rel } = dueMeta(due, undefined, undefined, undefined, true)
    return {
      id: x.id,
      k: [bal > 0 ? 'owing' : 'paid', ...(x.st === 'overdue' ? ['overdue'] : [])],
      search: `${x.id} ${x.m}`,
      c: [
        { v: <LinkButton className="font-mono tabular-nums" onClick={() => setOpenId(x.id)}>{x.id}</LinkButton>, sort: x.mi, s: `${x.m} · issued ${fmtDate(x.issued)}` },
        { v: x.orders.toLocaleString(), mono: true, sort: x.orders },
        { v: money(x.amt), mono: true, sort: x.amt },
        { v: x.paid ? money(x.paid) : '—', mono: true, sort: x.paid, tone: x.paid ? 'ok' : undefined },
        { v: bal > 0 ? money(bal) : '—', mono: true, sort: bal, tone: bal > 0 ? 'warn' : undefined },
        {
          raw: (
            <span className={`tf-due tf-due--${bal > 0 ? tone : 'done'}`}>
              <span className="tf-due__when">
                {fmtDate(due)}
                <Zone z="ET" />
              </span>
              {bal > 0 ? <span className="tf-due__rel">{rel}</span> : null}
            </span>
          ),
          sort: +due,
        },
        { v: label, chip: kind },
        { raw: <InvoiceAction invoice={x} onSend={actions.send} onPay={(i) => actions.takePayment(i)} /> },
      ],
    }
  })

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
      <DataTable
        noun="invoices"
        total={invoices.length}
        mobile="cards"
        min={960}
        search="Search by invoice or month"
        pills={[
          { key: 'all', label: 'All', count: invoices.length },
          { key: 'owing', label: 'Outstanding', count: invoices.filter((x) => balance(x) > 0).length, urgent: true },
          { key: 'overdue', label: 'Overdue', count: invoices.filter((x) => x.st === 'overdue').length, urgent: true },
          { key: 'paid', label: 'Paid', count: invoices.filter((x) => balance(x) <= 0).length },
        ]}
        cols={[
          { l: 'Invoice', w: 150, card: 'primary' },
          { l: 'Orders', w: 90, hideBelow: 'lg', card: 'hide', num: true },
          { l: 'Amount', w: 120, hideBelow: 'md', card: 'hide', num: true },
          { l: 'Paid', w: 120, hideBelow: 'lg', card: 'hide', num: true },
          { l: 'Outstanding', w: 120, card: 'secondary', num: true },
          { l: 'Due', w: 150, card: 'secondary' },
          { l: 'Status', w: 120, card: 'secondary' },
          { l: 'Actions', w: 150, pin: 'end', sort: false },
        ]}
        rows={rows}
        emptyText={`Nothing has been invoiced to ${client.n} yet. Raise the first one with New invoice.`}
      />
      <InvoicePeek invoice={opened} clients={[client]} onClose={() => setOpenId(null)} onPay={fromPeek((i) => actions.takePayment(i))} onSend={fromPeek(actions.send)} />
    </>
  )
}
