import { Btn, LinkButton } from '@/shared/ui/Button'
import { ISTATUS } from '@/data/business'
import { labelOf, money } from '@/shared/lib/format'
import { balance, dueOn } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import type { DataTableProps } from '@/shared/ui/tableModel'
import { Chip } from '@/shared/ui/Chip'
import { InvoiceDue } from './InvoiceDue'

const InvoiceAction = ({ invoice: i, onSend, onPay }: { invoice: Invoice; onSend: (i: Invoice) => void; onPay: (i: Invoice) => void }) =>
  !i.sent ? (
    <Btn size="sm" variant="outline" onClick={() => onSend(i)}>
      Send
    </Btn>
  ) : balance(i) > 0 ? (
    <Btn size="sm" variant="outline" onClick={() => onPay(i)}>
      Record payment
    </Btn>
  ) : null

type TableBits = Pick<DataTableProps, 'pills' | 'search' | 'total' | 'onClear' | 'emptyText' | 'emptyAction'>

export function InvoiceTable({
  rows,
  oneClient,
  onPay,
  onSend,
  onOpen,
  onClient,
  clients,
  ...table
}: TableBits & {
  rows: Invoice[]
  oneClient?: boolean
  onPay: (i: Invoice) => void
  onSend: (i: Invoice) => void
  onOpen: (i: Invoice) => void
  onClient?: (code: string) => void
  clients: Client[]
}) {
  const data: DataRow[] = rows.map((i) => {
    const bal = balance(i)
    const due = dueOn(i, clients.find((c) => c.n === i.cl)?.terms ?? '')
    const [label, kind] = labelOf(ISTATUS, i.st)
    return {
      id: i.id,
      k: [bal > 0 ? 'owing' : 'paid', ...(i.st === 'overdue' ? ['overdue'] : [])],
      onClick: () => onOpen(i),
      label: `Open ${i.id}`,
      search: `${i.id} ${i.cl} ${i.code} ${i.m}`,
      c: [
        {
          v: <LinkButton className="font-mono tabular-nums" onClick={() => onOpen(i)}>{i.id}</LinkButton>,
          sort: i.id,
          s: (
            <span className="font-normal">
              {oneClient ? null : <span className="min-[1280px]:hidden">{i.cl} · </span>}
              {i.m}
            </span>
          ),
        },
        ...(oneClient
          ? []
          : [{ v: onClient ? <LinkButton onClick={() => onClient(i.cl)}>{i.cl}</LinkButton> : i.cl, s: i.code !== i.cl ? i.code : undefined, sort: i.cl }]),
        { v: money(i.amt), mono: true, sort: i.amt, s: `${i.orders.toLocaleString()} order${i.orders === 1 ? '' : 's'}` },
        {
          v: bal > 0 ? money(bal) : '—',
          mono: true,
          sort: bal,
          tone: bal > 0 ? 'warn' : undefined,
          s:
            bal > 0 ? (
              <>
                {i.paid ? `${money(i.paid)} paid` : 'nothing paid yet'}
                <span className="min-[1280px]:hidden"> of {money(i.amt)}</span>
              </>
            ) : (
              `${money(i.paid)} paid in full`
            ),
        },
        {
          raw: (
            <div className="flex flex-wrap items-center gap-1">
              <Chip kind={kind}>{label}</Chip>
              {i.sent ? null : <Chip kind="r">Not sent</Chip>}
              <InvoiceDue due={due} owing={bal > 0} />
            </div>
          ),
          sort: +due,
        },
        { raw: <InvoiceAction invoice={i} onSend={onSend} onPay={onPay} /> },
      ],
    }
  })
  return (
    <DataTable
      noun="invoices"
      mobile="cards"
      min={590}
      cols={[
        { l: 'Invoice', w: 140, f: 0, card: 'primary' },
        ...(oneClient ? [] : [{ l: 'Client', w: 110, f: 0, hideBelow: 'xl', card: 'hide' } as const]),
        { l: 'Amount', w: 120, f: 0, hideBelow: 'xl', card: 'secondary', num: true },
        { l: 'Outstanding', w: 150, f: 0, card: 'secondary', num: true },
        { l: 'Status', w: 160, f: 1, card: 'secondary' },
        { l: 'Actions', w: 140, f: 0, pin: 'end', sort: false },
      ]}
      rows={data}
      footer={(ids) => {
        const chosen = new Set(ids)
        const sel = rows.filter((i) => chosen.has(i.id))
        return ['Total', ...(oneClient ? [] : [null]), money(sel.reduce((a, i) => a + i.amt, 0)), money(sel.reduce((a, i) => a + balance(i), 0)), null, null]
      }}
      {...table}
    />
  )
}
