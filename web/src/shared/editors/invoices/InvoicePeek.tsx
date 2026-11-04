import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'
import { Note } from '@/shared/ui/Layout'
import { ISTATUS } from '@/data/business'
import { fmtDate, labelOf, money } from '@/shared/lib/format'
import { balance, dueOn } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'
import { InvoiceDue } from './InvoiceDue'

export function InvoicePeek({
  invoice,
  clients,
  onClose,
  onPay,
  onSend,
}: {
  invoice: Invoice | null
  clients: Client[]
  onClose: () => void
  onPay: (i: Invoice) => void
  onSend: (i: Invoice) => void
}) {
  const i = invoice
  const bal = i ? balance(i) : 0
  const [label, kind] = i ? labelOf(ISTATUS, i.st) : ['', 'n' as const]
  return (
    <Peek
      open={!!i}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      eyebrow="Invoice"
      title={i?.id ?? ''}
      sub={i ? `${i.cl} · ${i.m}` : ''}
      actions={
        i ? (
          <>
            <Btn variant={i.sent ? 'outline' : 'primary'} onClick={() => onSend(i)}>
              {i.sent ? 'Send again' : 'Send'}
            </Btn>
            {bal > 0 ? <Btn onClick={() => onPay(i)}>Record payment</Btn> : null}
          </>
        ) : null
      }
    >
      {i ? (
        <>
          <KeyValues
            rows={[
              ['Status', <Chip kind={kind}>{label}</Chip>],
              ['Orders', <span className="font-mono tabular-nums">{i.orders.toLocaleString()}</span>],
              ['Amount', <span className="font-mono tabular-nums">{money(i.amt)}</span>],
              ['Paid', <span className="font-mono tabular-nums">{i.paid ? money(i.paid) : '—'}</span>],
              ['Outstanding', <span className="font-mono tabular-nums">{bal > 0 ? money(bal) : '—'}</span>],
              ['Issued', <span className="font-mono tabular-nums">{fmtDate(i.issued)}</span>],
              ['Due', <InvoiceDue due={dueOn(i, clients.find((c) => c.n === i.cl)?.terms ?? '')} owing={bal > 0} />],
              ['Sent', i.sent ? <span className="font-mono tabular-nums">{fmtDate(i.sent)}</span> : 'Not sent'],
            ]}
          />
          <Note top={12}>
            Payments are kept as a running total on the seed data; each payment’s date and reference arrive with the server.
          </Note>
        </>
      ) : null}
    </Peek>
  )
}
