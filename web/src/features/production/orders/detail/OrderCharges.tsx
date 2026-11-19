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

export function OrderCharges({ rows, total, fee, addOff, note, onAdd }: Props) {
  return (
    <Card id="charges" collapsible>
      <CardHead
        title={rows.length ? `Charges · ${rows.length}` : 'Charges'}
        actions={
          addOff ? null : (
            <Btn variant="outline" size="sm" onClick={onAdd}>
              Add a charge
            </Btn>
          )
        }
      />
      <CardBody>
        {note ? (
          <Note>{note}</Note>
        ) : rows.length ? (
          <ul className="m-0 grid list-none gap-3 p-0">
            {rows.map((c) => (
              <li key={c.id} data-charge="" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5">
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
          <p className="m-0 text-13">No charges yet. A county fee or a copy paid for this order goes here, and it is billed at cost.</p>
        )}
        {addOff && !note ? <p className="m-0 mt-3 text-13">{addOff}</p> : null}
        {rows.length && !note ? (
          <div data-charge="" className="mt-4 flex items-baseline justify-between gap-3 border-t border-border pt-3 text-13">
            <span>Charges on this order</span>
            <b className="font-mono tabular-nums">{total}</b>
          </div>
        ) : null}
        {fee && !note ? (
          <div className="mt-2 flex items-baseline justify-between gap-3 text-13">
            <span>
              Fee {fee.fee} + charges {total} =
            </span>
            <b className="font-mono tabular-nums">{fee.sum}</b>
          </div>
        ) : null}
        {note ? null : <p className="m-0 mt-3 text-13">Everyone on the order sees charges. Nobody has to approve them.</p>}
      </CardBody>
    </Card>
  )
}
