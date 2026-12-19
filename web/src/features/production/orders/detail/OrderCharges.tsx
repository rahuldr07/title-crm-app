import type { ReactNode } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'

interface ChargeRow {
  id: string
  kind: string
  payee: string | null
  amount: string
  by: string
  when: ReactNode
  billable?: boolean | undefined
}

interface Props {
  rows: readonly ChargeRow[]
  total: string
  fee: { fee: string; sum: string } | null
  addOff: string | null
  note: string | null
  onAdd: () => void
}

export function OrderCharges({ rows, total, fee, addOff, note, onAdd, fold = false }: Props & { fold?: boolean }) {
  return (
    <Card id="charges" {...(fold ? { collapsible: true, defaultOpen: false } : {})}>
      <CardHead
        title={rows.length ? `Credit card · ${rows.length}` : 'Credit card'}
        actions={
          addOff ? null : (
            <Btn variant="outline" size="sm" onClick={onAdd}>
              Add entry
            </Btn>
          )
        }
      />
      <CardBody>
        {note ? (
          <Note>{note}</Note>
        ) : rows.length ? (
          <ul className="m-0 grid list-none gap-2 p-0">
            {rows.map((c) => (
              <li key={c.id} data-charge="" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 rounded-ctl border border-border bg-card px-3.5 py-3">
                <b className="min-w-0 wrap-anywhere">{c.kind}</b>
                <b className="font-mono tabular-nums">{c.amount}</b>
                <span className="col-span-2 text-13">
                  {[c.payee, `by ${c.by}`].filter(Boolean).join(' · ')} · {c.when}
                  {fee && c.billable === false ? ' · not billed' : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-13">{addOff ? 'No charges on this order.' : 'No charges yet. County fees and copies go here at cost.'}</p>
        )}
        {rows.length && !note ? (
          <div data-charge="" className="mt-3 flex items-baseline justify-between gap-3 border-t border-border pt-2 text-13">
            <span>Charges on this order</span>
            <b className="font-mono tabular-nums">{total}</b>
          </div>
        ) : null}
        {fee && !note ? (
          <div className="mt-1 flex items-baseline justify-between gap-3 text-13">
            <span>
              Fee {fee.fee} + charges {total} =
            </span>
            <b className="font-mono tabular-nums">{fee.sum}</b>
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}
