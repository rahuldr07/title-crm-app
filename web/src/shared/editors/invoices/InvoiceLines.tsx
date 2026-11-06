import { PRODUCTS } from '@/data/catalog'
import { DataTable } from '@/shared/ui/DataTable'
import { money } from '@/shared/lib/format'
import { linesTotal } from '@/domain/invoices/billing'
import type { InvoiceLine } from '@/data/types'

const nameOf = (pr: string) => {
  const p = PRODUCTS.find((x) => x.id === pr)
  return p ? `${p.n} (${pr})` : pr
}

export function InvoiceLines({ lines, emptyText }: { lines: InvoiceLine[]; emptyText: string }) {
  const qty = lines.reduce((a, l) => a + l.qty, 0)
  return (
    <DataTable
      noun="lines"
      paged={false}
      min={300}
      features={{ resize: false, menu: false, keys: false, sizes: false }}
      cols={[
        { l: 'Product', f: 1.6 },
        { l: 'Orders', w: 70, f: 0, num: true },
        { l: 'Price', w: 90, f: 0, num: true, hideBelow: 'sm' },
        { l: 'Amount', w: 110, f: 0, num: true },
      ]}
      rows={lines.map((l) => ({
        id: `${l.pr}-${l.unit}`,
        c: [
          { v: nameOf(l.pr) },
          { v: l.qty, mono: true },
          { v: money(l.unit), mono: true, sort: l.unit },
          { v: money(l.amt), mono: true, sort: l.amt },
        ],
      }))}
      {...(lines.length ? { footer: ['Total', String(qty), '', money(linesTotal(lines))] } : {})}
      emptyText={emptyText}
    />
  )
}
