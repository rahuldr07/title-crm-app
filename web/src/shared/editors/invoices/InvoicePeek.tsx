import type { ReactNode } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'
import { Note } from '@/shared/ui/Layout'
import { ISTATUS } from '@/data/business'
import { fmtDate, labelOf, money } from '@/shared/lib/format'
import { balance, dueOn } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { InvoiceDue } from './InvoiceDue'
import { InvoiceLines } from './InvoiceLines'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { useGo } from '@/shared/hooks/useGo'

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
  const navigate = useGo()
  const payments = useInvoiceStore().payments.filter((p) => p.inv === i?.id)
  const last = payments.at(-1)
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
            <Btn variant="ghost" onClick={() => navigate({ to: '/billing/$invoiceId', params: { invoiceId: i.id }, search: { m: i.m } })}>
              Open
            </Btn>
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
              ...(bal > 0 ? [] : [['Status', <Chip kind={kind}>{label}</Chip>] satisfies [string, ReactNode]]),
              ['Orders', <span className="font-mono tabular-nums">{i.orders.toLocaleString()}</span>],
              ['Amount', <span className="font-mono tabular-nums">{money(i.amt)}</span>],
              ['Paid', <span className="font-mono tabular-nums">{i.paid ? money(i.paid) : '—'}</span>],
              ...(last ? [['Last payment', <span className="font-mono tabular-nums">received {fmtDate(last.on)} ET</span>] satisfies [string, ReactNode]] : []),
              ['Outstanding', <span className="font-mono tabular-nums">{bal > 0 ? money(bal) : '—'}</span>],
              ['Issued', <span className="font-mono tabular-nums">{fmtDate(i.issued)}</span>],
              ['Due', <InvoiceDue due={dueOn(i, clients.find((c) => c.n === i.cl)?.terms ?? '')} owing={bal > 0} />],
              ['Sent', i.sent ? <span className="font-mono tabular-nums">{fmtDate(i.sent)}</span> : 'Not sent'],
            ]}
          />
          {i.lines ? (
            <>
              <SectionHead>What it bills</SectionHead>
              <InvoiceLines narrow lines={i.lines} emptyText="This invoice has no lines." />
            </>
          ) : (
            <Note top={12}>Issued before this register kept lines: {i.orders.toLocaleString()} orders for {i.m}, as one amount.</Note>
          )}
          <SectionHead>Payments</SectionHead>
          {payments.length ? (
            <List>
              {payments.map((p, n) => (
                <ListItem
                  key={`${p.inv}-${n}`}
                  title={`${fmtDate(p.on)} ET`}
                  detail={p.ref || 'no reference'}
                  right={<span className="font-mono tabular-nums">{money(p.amt)}</span>}
                />
              ))}
            </List>
          ) : (
            <Note size="body" margin={0}>
              {i.paid ? `${money(i.paid)} paid (recorded as one total).` : 'Nothing has been paid yet.'}
            </Note>
          )}
        </>
      ) : null}
    </Peek>
  )
}
