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
        mobile="cards"
        paged={false}
        cols={[{ l: 'Client', f: 1.2, card: 'primary' }, ...AGE_BUCKETS.map((b) => ({ l: b, num: true as const, card: 'secondary' as const })), { l: 'Still owed', num: true, card: 'secondary' }]}
        rows={rows.map((r) => ({
          id: r.cl,
          onClick: () => onClient(r.cl),
          label: `Open the statement for ${r.cl}`,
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
        Days past due, as of {fmtDate(now())} ET.
      </Note>
    </>
  )
}
