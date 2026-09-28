import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { ISTATUS } from '@/data/business'
import { balance } from '@/domain/invoices/invoices'
import { labelOf, money } from '@/shared/lib/format'
import type { Client, Invoice } from '@/data/types'

export function ClientInvoices({ client, invoices }: { client: Client; invoices: Invoice[] }) {
  const rows: DataRow[] = invoices.map((x) => {
    const bal = balance(x)
    const [label, kind] = labelOf(ISTATUS, x.st)
    return {
      id: x.id,
      k: [bal > 0 ? 'owing' : 'paid', ...(x.st === 'overdue' ? ['overdue'] : [])],
      search: `${x.id} ${x.m}`,
      c: [
        { v: x.id, mono: true },
        { v: x.m, sort: x.mi },
        { v: x.orders.toLocaleString(), mono: true },
        { v: money(x.amt), mono: true },
        { v: x.paid ? money(x.paid) : '—', mono: true },
        { v: bal > 0 ? money(bal) : '—', mono: true },
        { v: label, chip: kind },
      ],
    }
  })

  return (
    <DataTable
      noun="invoices"
      total={invoices.length}
      min={880}
      search="Search by invoice or month"
      pills={[
        { key: 'all', label: 'All', count: invoices.length },
        {
          key: 'owing',
          label: 'Owing',
          count: invoices.filter((x) => balance(x) > 0).length,
          urgent: true,
        },
        {
          key: 'overdue',
          label: 'Overdue',
          count: invoices.filter((x) => x.st === 'overdue').length,
          urgent: true,
        },
        { key: 'paid', label: 'Settled', count: invoices.filter((x) => balance(x) <= 0).length },
      ]}
      cols={[
        { l: 'Invoice', w: 150 },
        { l: 'Month', w: 110 },
        { l: 'Orders', w: 90 },
        { l: 'Amount', w: 120 },
        { l: 'Received', w: 120 },
        { l: 'Outstanding', w: 120 },
        { l: 'Status', w: 120 },
      ]}
      rows={rows}
      emptyText={`Nothing has been invoiced to ${client.n} yet.`}
    />
  )
}
