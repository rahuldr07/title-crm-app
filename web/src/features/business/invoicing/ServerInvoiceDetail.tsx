import type { ReactNode } from 'react'
import { CopyButton } from '@/shared/ui/CopyButton'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { FormActions } from '@/shared/ui/Form'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Note } from '@/shared/ui/Layout'
import { usd } from '@/domain/clients/clients.map'
import { fmtUsDate } from '@/shared/lib/format'
import { usDay } from '@/domain/people/staff.map'
import { invoiceRefusal, useInvoiceBook } from '@/domain/invoices/invoiceBook'
import { useInvoiceDetail } from '@/domain/invoices/useInvoicesServer'
import { METHOD_LABEL, STATUS_LABEL, actionsFor } from '@/domain/invoices/invoices.map'
import { blockedBy } from '@/shared/lib/buttonProps'

const day = (iso: string | null): string => (iso ? fmtUsDate(usDay(iso)) : '—')

export function InvoiceDetailModal({ id, onClose, onPay, onCredit, onIssue, onVoid }: { id: string; onClose: () => void; onPay: () => void; onCredit: () => void; onIssue: () => void; onVoid: () => void }) {
  const q = useInvoiceDetail(id)
  const book = useInvoiceBook()
  const manage = invoiceRefusal(book, 'manage', 'Changing this invoice')
  const record = invoiceRefusal(book, 'record', 'Recording a payment')
  if (q.isError) return <Banner tone="danger">The invoice could not be read from the server.</Banner>
  const i = q.data
  if (!i) return <p className="text-muted-foreground">Loading the invoice.</p>
  const a = actionsFor(i)
  const [label, kind] = STATUS_LABEL[i.status]
  return (
    <>
      <KeyValues
        rows={[
          ...(i.number ? ([['Invoice', <span className="inline-flex items-center gap-1 font-mono">{i.number}<CopyButton value={i.number} what="invoice number" /></span>]] as [string, ReactNode][]) : []),
          ['Client', `${i.client_name} (${i.client_code})`],
          ['Status', <Chip kind={kind}>{label}</Chip>],
          ['Month', i.month ?? '—'],
          ['Issued', day(i.issued_on)],
          ['Due', day(i.due_on)],
          ['Total', <span className="font-mono tabular-nums">{usd(i.total)}</span>],
          ['Paid', <span className="font-mono tabular-nums">{usd(i.paid)}</span>],
          ['Credited', <span className="font-mono tabular-nums">{usd(i.credited)}</span>],
          ['Outstanding', <b className="font-mono tabular-nums">{usd(i.outstanding)}</b>],
        ]}
      />
      {i.void_note ? (
        <Banner tone="danger" margin="12px 0 0">
          Voided: {i.void_note}
        </Banner>
      ) : null}
      <h3 className="mt-4 mb-1 text-sm">Lines</h3>
      <MatrixTable label="Invoice lines" min={460}>
        <thead>
          <tr>
            <Th>Description</Th>
            <Th num>Qty</Th>
            <Th num>Unit</Th>
            <Th num>Amount</Th>
          </tr>
        </thead>
        <tbody>
          {i.lines.map((l) => (
            <tr key={l.id}>
              <td>{l.description}</td>
              <td className="text-right font-mono tabular-nums">{l.quantity}</td>
              <td className="text-right font-mono tabular-nums">{usd(l.unit_amount)}</td>
              <td className="text-right font-mono tabular-nums">{usd(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </MatrixTable>
      {i.payments.length ? (
        <>
          <h3 className="mt-4 mb-1 text-sm">Payments</h3>
          <ul className="m-0 list-none p-0 text-13">
            {i.payments.map((p) => (
              <li className="py-1" key={p.id}>
                {day(p.received_on)} · <span className="font-mono tabular-nums">{usd(p.amount)}</span> · {METHOD_LABEL[p.method]}
                {p.reference ? ` · ${p.reference}` : ''}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {i.credit_notes.length ? (
        <>
          <h3 className="mt-4 mb-1 text-sm">Credit notes</h3>
          <ul className="m-0 list-none p-0 text-13">
            {i.credit_notes.map((c) => (
              <li className="py-1" key={c.id}>
                <span className="font-mono tabular-nums">{c.number}</span> · {day(c.issued_on)} · <span className="font-mono tabular-nums">{usd(c.amount)}</span> · {c.reason_note}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {!a.issue && !a.pay ? <Note top={12}>Nothing more can be done to this invoice.</Note> : null}
      <FormActions>
        <Btn variant="outline" onClick={onClose}>
          Close
        </Btn>
        {a.void ? (
          <Btn variant="destructive" {...blockedBy(manage)} onClick={onVoid}>
            Void draft
          </Btn>
        ) : null}
        {a.issue ? (
          <Btn {...blockedBy(manage)} onClick={onIssue}>
            Issue
          </Btn>
        ) : null}
        {a.credit ? (
          <Btn variant="outline" {...blockedBy(manage)} onClick={onCredit}>
            Credit note
          </Btn>
        ) : null}
        {a.pay ? (
          <Btn {...blockedBy(record)} onClick={onPay}>
            Record payment
          </Btn>
        ) : null}
      </FormActions>
    </>
  )
}
