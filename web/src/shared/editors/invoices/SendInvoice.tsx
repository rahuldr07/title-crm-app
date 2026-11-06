import type { ToastSpec } from '@/shared/lib/toastSpec'
import { useState } from 'react'
import { MailButton } from '@/shared/ui/Anchor'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { KeyValues } from '@/shared/ui/DetailList'
import { FormActions } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { useSession } from '@/domain/auth/SessionProvider'
import { useClients } from '@/domain/company/clients'
import { sendInvoice, sendRefusal } from '@/domain/invoices/invoiceWrites'
import type { Client, Invoice } from '@/data/types'
import { fmtDate, money } from '@/shared/lib/format'
import { dueOn } from '@/domain/invoices/invoices'

function invoiceMail(i: Invoice, client: Client) {
  const subject = `Invoice ${i.id} — ${i.m}`
  const body = [
    'Hello,',
    '',
    `Invoice ${i.id} covers ${i.orders.toLocaleString()} order${i.orders === 1 ? '' : 's'} in ${i.m}: ${money(i.amt)}, issued ${fmtDate(i.issued)}, due ${fmtDate(dueOn(i, client.terms))}. Terms: ${client.terms}.`,
    '',
    ...(i.lines ? [...i.lines.map((l) => `${l.pr}: ${l.qty} × ${money(l.unit)} = ${money(l.amt)}`), `Total: ${money(i.amt)}`, ''] : []),
    'Thank you.',
  ].join('\n')
  const to = client.e.trim()
  return { to, subject, body, href: `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` }
}

export function SendInvoice({
  invoice,
  onCancel,
  onClient,
  onDone,
}: {
  invoice: Invoice
  onCancel: () => void
  onClient: () => void
  onDone: (toast: ToastSpec) => void
}) {
  const { me } = useSession()
  const clients = useClients()
  const client = clients.find((c) => c.n === invoice.cl)
  const [refused, setRefused] = useState<string | null>(null)
  const why = refused ?? sendRefusal(me, invoice, clients)
  const mail = client ? invoiceMail(invoice, client) : null

  return (
    <>
      {mail ? (
        <KeyValues
          rows={[
            ['To', mail.to || '—'],
            ['Subject', mail.subject],
            ['Message', <span className="whitespace-pre-line">{mail.body}</span>],
          ]}
        />
      ) : null}
      <Note top={14}>
        Send marks the invoice sent and opens your mail app with this filled in, until the server mails invoices itself.
      </Note>
      {why ? (
        <div role="alert">
          <Banner tone="danger" margin="12px 0 0">
            {why}
          </Banner>
        </div>
      ) : null}
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          {why ? 'Close' : 'Cancel'}
        </Btn>
        {mail && !mail.to ? (
          <Btn variant="outline" onClick={onClient}>
            Open {invoice.cl}
          </Btn>
        ) : null}
        {mail && !why ? (
          <MailButton
            href={mail.href}
            onClick={(e) => {
              const failed = sendInvoice(me, invoice.id)
              if (!failed) return onDone({ title: `${invoice.id} marked sent`, rec: invoice.id, text: 'Finish it in your mail app.' })
              e.preventDefault()
              setRefused(failed)
            }}
          >
            Send
          </MailButton>
        ) : null}
      </FormActions>
    </>
  )
}
