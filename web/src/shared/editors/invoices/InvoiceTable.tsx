import { Btn, LinkButton } from '@/shared/ui/Button'
import { ISTATUS } from '@/data/business'
import { dayGap, fmtDate, labelOf, money } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { balance, dueOn } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import type { DataTableProps } from '@/shared/ui/tableModel'
import { Chip } from '@/shared/ui/Chip'
import { useVariant } from '@/shared/lib/appearance'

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
  const plain = useVariant() === 'reference' ? 'text-foreground' : undefined
  const data: DataRow[] = rows.map((i) => {
    const bal = balance(i)
    const due = dueOn(i, clients.find((c) => c.n === i.cl)?.terms ?? '')
    const [, kind] = labelOf(ISTATUS, i.st)
    const late = dayGap(due, now())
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
          : [{ v: onClient ? <LinkButton className={plain} onClick={() => onClient(i.cl)}>{i.cl}</LinkButton> : i.cl, s: i.code !== i.cl ? i.code : undefined, sort: i.cl }]),
        { v: money(i.amt), mono: true, sort: i.amt, s: `${i.orders.toLocaleString()} order${i.orders === 1 ? '' : 's'}` },
        bal > 0
          ? {
              v: money(bal),
              mono: true,
              sort: bal,
              tone: 'warn' as const,
              s: (
                <>
                  {i.paid ? `${money(i.paid)} paid` : 'nothing paid yet'}
                  <span className="min-[1280px]:hidden"> of {money(i.amt)}</span>
                </>
              ),
            }
          : { raw: <span className="text-13 text-ink2">Paid in full</span>, sort: 0 },
        {
          raw: (
            <div className="grid justify-items-start gap-0.5">
              <span className="flex flex-wrap items-center gap-1">
                <Chip kind={bal > 0 ? kind : 'v'}>{bal <= 0 ? 'Paid' : late > 0 ? `${late} day${late === 1 ? '' : 's'} late` : late === 0 ? 'Due today' : `Due in ${-late} day${late === -1 ? '' : 's'}`}</Chip>
                {i.sent ? null : <Chip kind="r">Not sent</Chip>}
              </span>
              <span className="text-13 text-ink2 tabular-nums">{fmtDate(due)}</span>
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
        { l: 'Due (ET)', w: 160, f: 1, card: 'secondary' },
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
