import { Btn, LinkButton } from '@/shared/ui/Button'
import { ISTATUS } from '@/data/business'
import { fmtDate, labelOf, money } from '@/shared/lib/format'
import { balance, dueOn } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'
import { DataTable } from '@/shared/ui/DataTable'
import { Chip } from '@/shared/ui/Chip'
import { InvoiceDue } from './InvoiceDue'

export const InvoiceAction = ({ invoice: i, onSend, onPay }: { invoice: Invoice; onSend: (i: Invoice) => void; onPay: (i: Invoice) => void }) =>
  !i.sent ? (
    <Btn size="sm" variant="outline" onClick={() => onSend(i)}>
      Send
    </Btn>
  ) : balance(i) > 0 ? (
    <Btn size="sm" variant="outline" onClick={() => onPay(i)}>
      Record payment
    </Btn>
  ) : (
    <span className="text-13">Paid</span>
  )

export function InvoiceTable({
  rows,
  scope,
  onPay,
  onSend,
  onOpen,
  onClear,
  onClient,
  clients,
}: {
  rows: Invoice[]
  scope: string
  onPay: (i: Invoice) => void
  onSend: (i: Invoice) => void
  onOpen: (i: Invoice) => void
  onClear: () => void
  onClient: (code: string) => void
  clients: Client[]
}) {
  return (
    <DataTable
      noun="invoices"
      mobile="cards"
      min={720}
      cols={[
        { l: 'Invoice', w: 170, f: 0, card: 'primary' },
        { l: 'Client', w: 110, f: 0, card: 'secondary' },
        { l: 'Amount', w: 130, f: 0, hideBelow: 'md', card: 'hide', num: true },
        { l: 'Outstanding', w: 150, f: 0, card: 'secondary', num: true },
        { l: 'Due', w: 140, f: 0, hideBelow: 'lg', card: 'hide' },
        { l: 'Status', w: 130, f: 0, card: 'secondary' },
        { l: 'Actions', w: 150, f: 0, pin: 'end', sort: false },
      ]}
      rows={rows.map((i) => {
        const bal = balance(i)
        const due = dueOn(i, clients.find((c) => c.n === i.cl)?.terms ?? '')
        const [label, kind] = labelOf(ISTATUS, i.st)
        return {
          id: i.id,
          search: `${i.id} ${i.cl} ${i.code} ${i.m}`,
          c: [
            { v: <LinkButton className="font-mono tabular-nums" onClick={() => onOpen(i)}>{i.id}</LinkButton>, sort: i.id, s: `${i.m} · issued ${fmtDate(i.issued)}` },
            { v: <LinkButton onClick={() => onClient(i.cl)}>{i.cl}</LinkButton>, s: i.code !== i.cl ? i.code : undefined, sort: i.cl },
            { v: money(i.amt), mono: true, sort: i.amt, s: `${i.orders.toLocaleString()} order${i.orders === 1 ? '' : 's'}` },
            { v: bal > 0 ? money(bal) : '—', mono: true, sort: bal, tone: bal > 0 ? 'warn' : undefined, s: i.paid ? `${money(i.paid)} paid` : 'nothing paid yet' },
            { raw: <InvoiceDue due={due} owing={bal > 0} />, sort: +due },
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
            { raw: <InvoiceAction invoice={i} onSend={onSend} onPay={onPay} /> },
          ],
        }
      })}
      emptyText={`No invoices match ${scope}. Clear the filters, or pick another client or month in the grid.`}
      emptyAction={
        <Btn size="sm" variant="outline" onClick={onClear}>
          Clear filters
        </Btn>
      }
    />
  )
}
