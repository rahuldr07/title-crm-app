import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { now } from '@/shared/lib/clock'
import { fmtDate, money } from '@/shared/lib/format'
import { AGE_BUCKETS, ageTotal, ageing } from '@/domain/invoices/aging'
import type { Client, Invoice } from '@/data/types'

const shown = (v: number) => (v ? money(v) : '—')

export function Ageing({ all, clients, onClient }: { all: Invoice[]; clients: Client[]; onClient: (cl: string) => void }) {
  const rows = ageing(all, clients)
  const total = ageTotal(rows)
  return (
    <>
      <DataTable
        noun="clients"
        min={860}
        paged={false}
        cols={[{ l: 'Client', f: 1.2 }, ...AGE_BUCKETS.map((b) => ({ l: b, num: true as const })), { l: 'Still owed', num: true }]}
        rows={rows.map((r) => ({
          id: r.cl,
          onClick: () => onClient(r.cl),
          label: `Show what ${r.cl} owes`,
          c: [
            { v: <span className="font-semibold text-primary">{r.cl}</span>, sort: r.cl },
            ...AGE_BUCKETS.map((b, n) => ({ v: shown(r.owed[b]), mono: true, sort: r.owed[b], tone: n > 0 && r.owed[b] ? ('bad' as const) : undefined })),
            { v: money(r.total), mono: true, sort: r.total },
          ],
        }))}
        footer={[total.cl, ...AGE_BUCKETS.map((b) => shown(total.owed[b])), money(total.total)]}
        emptyText="Nothing is owed. Every invoice is paid."
      />
      <Note top={10}>
        What each client still owes, by days past the due date its terms give, on {fmtDate(now())} ET. Open a client to see its
        invoices, the longest overdue first, and record a payment there.
      </Note>
    </>
  )
}
