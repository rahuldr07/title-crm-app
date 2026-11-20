import { Btn } from '@/shared/ui/Button'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { fmtDate, money, MONTHS } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { Chip } from '@/shared/ui/Chip'
import type { Client, Invoice } from '@/data/types'
import { toBillRows } from './invoiceView'

export function ToBill({ all, clients, onInvoice, onClient }: { all: Invoice[]; clients: Client[]; onInvoice: (cl: string) => void; onClient: (cl: string) => void }) {
  const rows = toBillRows(clients, all)
  const ready = rows.filter((r) => !r.why)
  const later = rows.filter((r) => r.why)
  const sum = (list: typeof rows, k: 'unbilled' | 'unbilledAmt') => list.reduce((a, r) => a + r.f[k], 0)
  const next = `1 ${MONTHS[(now().getMonth() + 1) % 12] ?? ''}`
  const two = (a: string, b: string | null) => (
    <span className="grid">
      <span>{a}</span>
      {b === null ? null : <span>{b}</span>}
    </span>
  )
  return (
    <>
      <DataTable
        noun="clients"
        min={840}
        mobile="cards"
        paged={false}
        cols={[
          { l: 'Client', f: 1, card: 'primary' },
          { l: 'Delivered, not invoiced', w: 170, f: 0, num: true, card: 'hide' },
          { l: 'Amount', w: 130, f: 0, num: true, card: 'secondary' },
          { l: 'Oldest delivery (ET)', w: 150, f: 0, card: 'secondary' },
          { l: 'Next step', f: 1.6, sort: false, card: 'secondary' },
        ]}
        rows={rows.map(({ c, f, why, oldest }) => ({
          id: c.n,
          onClick: () => onClient(c.n),
          label: `Open ${c.n}`,
          c: [
            { v: <span className="font-semibold text-primary">{c.n}</span>, sort: c.n },
            { v: f.unbilled.toLocaleString(), mono: true, sort: f.unbilled },
            { v: money(f.unbilledAmt), mono: true, sort: f.unbilledAmt, s: <span className="hidden [.tf-cards_&]:block">{f.unbilled.toLocaleString()} delivered, not invoiced</span> },
            { v: oldest ? fmtDate(oldest) : '', sort: oldest ? +oldest : 0 },
            {
              v: why ?? '',
              raw: why ? (
                <span title={why}>
                  <Chip kind="n">Bills on {next}</Chip>
                </span>
              ) : (
                <Btn size="sm" variant="outline" aria-label={`Draft ${c.n}`} onClick={() => onInvoice(c.n)}>
                  Draft
                </Btn>
              ),
            },
          ],
        }))}
        footer={[
          two('Ready to bill now', later.length ? `Waiting for ${next}` : null),
          two(sum(ready, 'unbilled').toLocaleString(), later.length ? sum(later, 'unbilled').toLocaleString() : null),
          two(money(sum(ready, 'unbilledAmt')), later.length ? money(sum(later, 'unbilledAmt')) : null),
          '',
          '',
        ]}
        emptyText="Every delivered order is on an invoice. Orders appear here once they are sent to the client."
      />
      <Note top={10}>
        Each line bills the price fixed on the order when it came in.
      </Note>
    </>
  )
}
