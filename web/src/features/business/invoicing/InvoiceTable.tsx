import { Btn, LinkButton } from '@/shared/ui/Button'
import { ISTATUS } from '@/data/business'
import { fmtDate, labelOf, money } from '@/shared/lib/format'
import { balance, dueOn } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'
import { DataTable } from '@/shared/ui/DataTable'
import { Chip, Due } from '@/shared/ui/Chip'
import { Zone } from '@/shared/ui/Zone'

export function InvoiceTable({
  rows,
  scope,
  onPay,
  onSend,
  onClear,
  onClient,
  clients,
}: {
  rows: Invoice[]
  scope: string
  onPay: (i: Invoice) => void
  onSend: (i: Invoice) => void
  onClear: () => void
  onClient: (code: string) => void
  clients: Client[]
}) {
  return (
    <DataTable
      noun="invoices"
      min={1380}
      cols={[
        { l: 'Invoice', w: 160, f: 0 },
        { l: 'Client', w: 150, f: 0 },
        { l: 'Month', w: 120, f: 0 },
        { l: 'Orders', w: 90, f: 0 },
        { l: 'Amount', w: 130, f: 0 },
        { l: 'Paid', w: 130, f: 0 },
        { l: 'Outstanding', w: 130, f: 0 },
        { l: 'Due', w: 230, f: 0 },
        { l: 'Status', w: 110, f: 0 },
        { l: '', w: 150, f: 0 },
      ]}
      rows={rows.map((i) => {
        const bal = balance(i)
        const due = dueOn(i, clients.find((c) => c.n === i.cl)?.terms ?? '')
        const [label, kind] = labelOf(ISTATUS, i.st)
        return {
          id: i.id,
          c: [
            { v: i.id, mono: true, s: `issued ${fmtDate(i.issued)}` },
            { v: <LinkButton onClick={() => onClient(i.cl)}>{i.cl}</LinkButton>, s: i.code, sort: i.cl },
            { v: i.m, sort: i.mi },
            { v: i.orders.toLocaleString(), mono: true, sort: i.orders },
            { v: money(i.amt), mono: true, sort: i.amt },
            {
              v: <span className={i.paid ? 'text-success-strong' : ''}>{i.paid ? money(i.paid) : '—'}</span>,
              mono: true,
              sort: i.paid,
            },
            {
              v: <span className={bal > 0 ? 'text-warning-strong' : ''}>{bal > 0 ? money(bal) : '—'}</span>,
              mono: true,
              sort: bal,
            },
            {
              raw:
                bal > 0 ? (
                  <Due at={due} zone="ET" days />
                ) : (
                  <span className="font-mono tabular-nums">
                    {fmtDate(due)} <Zone z="ET" />
                  </span>
                ),
              sort: +due,
            },
            i.sent
              ? { v: label, chip: kind }
              : {
                  raw: (
                    <span className="flex flex-wrap gap-1">
                      <Chip kind={kind}>{label}</Chip>
                      <Chip kind="r">Not sent</Chip>
                    </span>
                  ),
                  sort: label,
                },
            {
              raw: !i.sent ? (
                <Btn size="sm" variant="outline" onClick={() => onSend(i)}>
                  Send
                </Btn>
              ) : bal > 0 ? (
                <Btn size="sm" variant="outline" onClick={() => onPay(i)}>
                  Record payment
                </Btn>
              ) : null,
            },
          ],
        }
      })}
      emptyText={`No invoices match ${scope}. Clear the filters, or pick another client or month in the grid above.`}
      emptyAction={
        <Btn size="sm" variant="outline" onClick={onClear}>
          Clear filters
        </Btn>
      }
    />
  )
}
