import { Btn } from '@/shared/ui/Button'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { money } from '@/shared/lib/format'
import { clientFigures } from '@/domain/invoices/billing'
import { issueWhy } from '@/shared/editors/invoices/billableFirst'
import type { Client, Invoice } from '@/data/types'

export function ToBill({ all, clients, onInvoice, onClient }: { all: Invoice[]; clients: Client[]; onInvoice: (cl: string) => void; onClient: (cl: string) => void }) {
  const rows = clients
    .map((c) => ({ c, f: clientFigures(c, all), why: issueWhy(c, all) }))
    .filter((r) => r.f.unbilled > 0)
    .sort((a, b) => Number(!!a.why) - Number(!!b.why) || b.f.unbilledAmt - a.f.unbilledAmt)
  const total = rows.reduce((a, r) => a + r.f.unbilledAmt, 0)
  return (
    <>
      <DataTable
        noun="clients"
        min={720}
        mobile="cards"
        paged={false}
        cols={[
          { l: 'Client', f: 1 },
          { l: 'Delivered, not invoiced', w: 170, f: 0, num: true },
          { l: 'Amount', w: 130, f: 0, num: true },
          { l: 'Next step', f: 1.6, sort: false },
        ]}
        rows={rows.map(({ c, f, why }) => ({
          id: c.n,
          onClick: () => onClient(c.n),
          label: `Open ${c.n}`,
          c: [
            { v: <span className="font-semibold text-primary">{c.n}</span>, sort: c.n },
            { v: f.unbilled.toLocaleString(), mono: true, sort: f.unbilled },
            { v: money(f.unbilledAmt), mono: true, sort: f.unbilledAmt },
            {
              v: why ?? '',
              raw: why ? (
                <span className="text-13">{why}</span>
              ) : (
                <Btn size="sm" onClick={() => onInvoice(c.n)}>
                  Invoice {c.n}
                </Btn>
              ),
            },
          ],
        }))}
        footer={['All clients', String(rows.reduce((a, r) => a + r.f.unbilled, 0)), money(total), '']}
        emptyText="Every delivered order is on an invoice. Orders appear here once they are sent to the client."
      />
      <Note top={10}>
        An order is ready to invoice once it is sent. Each line is billed at the price fixed on the order when it came in,
        which is the client’s price for that product.
      </Note>
    </>
  )
}
