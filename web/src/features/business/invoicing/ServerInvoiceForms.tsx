import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Fault } from '@/shared/ui/Fault'
import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { usd } from '@/domain/clients/clients.map'
import { useInvoiceWrites, useInvoiceWritesPending } from '@/domain/invoices/useInvoicesServer'
import { METHODS, METHOD_LABEL, creditProblem, invoiceName, paymentProblem } from '@/domain/invoices/invoices.map'
import type { PaymentMethod, WireInvoice } from '@/domain/invoices/invoices.api'

function Actions({ onCancel, verb, busy, danger }: { onCancel: () => void; verb: string; busy: boolean; danger?: boolean }) {
  return (
    <FormActions>
      <Btn variant="outline" onClick={onCancel}>
        Back
      </Btn>
      <Btn submit variant={danger ? 'destructive' : 'primary'} busy={busy}>
        {verb}
      </Btn>
    </FormActions>
  )
}

export function DraftForm({ clients, clientId, month, orderId, onCancel, onDone }: { clients: [string, string][]; clientId: string | undefined; month: string | undefined; orderId: string | undefined; onCancel: () => void; onDone: (toast: ToastSpec) => void }) {
  const writes = useInvoiceWrites()
  const busy = useInvoiceWritesPending()
  const [client, setClient] = useState(clientId ?? clients[0]?.[0] ?? '')
  const [when, setWhen] = useState(month ?? '')
  const [fault, setFault] = useState<string | null>(null)
  const submit = async () => {
    if (!client) return setFault('Choose the client to bill.')
    if (!orderId && when && !/^\d{4}-(0[1-9]|1[0-2])$/.test(when)) return setFault('Write the month as 2026-07.')
    const out = await writes.draft({ client_id: client, ...(when && !orderId ? { month: when } : {}), ...(orderId ? { order_id: orderId } : {}) })
    if (out.error) return setFault(out.error)
    onDone({ title: 'Draft created', rec: out.value ? invoiceName(out.value) : 'Draft', text: 'Open it from the register to issue it.' })
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Client" wide>
          <Combobox label="Client" value={client} onChange={setClient} options={clients.map(([id, name]) => [id, name] as const)} />
        </Field>
        {orderId ? null : (
          <Field label="Month" hint="Like 2026-07. Leave empty for a client that is invoiced for every order." wide>
            <Input label="Month" mono placeholder="2026-07" value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
        )}
      </Fields>
      <Note top={8}>The draft takes every delivered, unbilled order of that month at the fee it was priced at. Nothing is final until you issue it.</Note>
      <Actions onCancel={onCancel} verb="Create draft" busy={busy} />
    </form>
  )
}

export function IssueForm({ invoice, onCancel, onDone }: { invoice: WireInvoice; onCancel: () => void; onDone: (toast: ToastSpec) => void }) {
  const writes = useInvoiceWrites()
  const busy = useInvoiceWritesPending()
  const [on, setOn] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const submit = async () => {
    if (on && !/^\d{4}-\d{2}-\d{2}$/.test(on)) return setFault('Write the day as 2026-07-31, or leave it empty for today.')
    const out = await writes.issue(invoice.id, on || undefined)
    if (out.error) return setFault(out.error)
    onDone({ title: `${out.value?.number ?? 'The invoice'} issued`, rec: out.value?.number ?? invoiceName(invoice), text: `For ${usd(invoice.total)}.` })
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Fault text={fault} />
      <Note plain size="body">
        {invoice.client_name} · {usd(invoice.total)} · {invoice.line_count} line{invoice.line_count === 1 ? '' : 's'}. Issuing gives it a number and fixes the client’s details on it.
      </Note>
      <Fields>
        <Field label="Issued on" hint="YYYY-MM-DD. Empty means today in the client’s time zone." wide>
          <Input label="Issued on" mono placeholder="2026-07-31" value={on} onChange={(e) => setOn(e.target.value)} />
        </Field>
      </Fields>
      <Actions onCancel={onCancel} verb="Issue invoice" busy={busy} />
    </form>
  )
}

export function VoidForm({ invoice, onCancel, onDone }: { invoice: WireInvoice; onCancel: () => void; onDone: (toast: ToastSpec) => void }) {
  const writes = useInvoiceWrites()
  const busy = useInvoiceWritesPending()
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const submit = async () => {
    if (!note.trim()) return setFault('A reason is required, so the register explains itself later.')
    const out = await writes.void(invoice.id, note.trim())
    if (out.error) return setFault(out.error)
    onDone({ title: 'Draft voided', rec: invoiceName(invoice), text: 'Its orders are unbilled again.' })
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Reason" wide>
          <Textarea field label="Reason" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Fields>
      <Actions onCancel={onCancel} verb="Void draft" busy={busy} danger />
    </form>
  )
}

export function PayForm({ invoice, onCancel, onDone }: { invoice: WireInvoice; onCancel: () => void; onDone: (toast: ToastSpec) => void }) {
  const writes = useInvoiceWrites()
  const busy = useInvoiceWritesPending()
  const [amount, setAmount] = useState(invoice.outstanding)
  const [method, setMethod] = useState<PaymentMethod>('ach')
  const [reference, setReference] = useState('')
  const [on, setOn] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const submit = async () => {
    const problem = paymentProblem(amount, invoice.outstanding)
    if (problem) return setFault(problem)
    if (on && !/^\d{4}-\d{2}-\d{2}$/.test(on)) return setFault('Write the day as 2026-07-31, or leave it empty for today.')
    const out = await writes.pay(invoice.id, { amount: amount.trim(), method, ...(reference.trim() ? { reference: reference.trim() } : {}), ...(on ? { received_on: on } : {}) })
    if (out.error) return setFault(out.error)
    onDone(
      out.value && out.value.status === 'paid'
        ? { title: `${invoiceName(invoice)} is paid in full`, rec: invoiceName(invoice) }
        : { title: 'Payment recorded', rec: invoiceName(invoice), text: `${usd(amount.trim())} on ${invoiceName(invoice)}.` },
    )
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Fault text={fault} />
      <Note plain size="body">
        {invoice.client_name} owes {usd(invoice.outstanding)} on {invoiceName(invoice)}.
      </Note>
      <Fields>
        <Field label="Amount received (USD)" wide>
          <Input label="Amount received" mono value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Method">
          <Select<PaymentMethod> label="Method" value={method} onChange={setMethod} options={METHODS.map((m) => [m, METHOD_LABEL[m]] as const)} />
        </Field>
        <Field label="Received on" hint="YYYY-MM-DD, empty for today.">
          <Input label="Received on" mono placeholder="2026-07-31" value={on} onChange={(e) => setOn(e.target.value)} />
        </Field>
        <Field label="Reference" wide>
          <Input label="Reference" placeholder="Check number, wire reference" value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </Fields>
      <Actions onCancel={onCancel} verb="Record payment" busy={busy} />
    </form>
  )
}

export function CreditForm({ invoice, onCancel, onDone }: { invoice: WireInvoice; onCancel: () => void; onDone: (toast: ToastSpec) => void }) {
  const writes = useInvoiceWrites()
  const busy = useInvoiceWritesPending()
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const submit = async () => {
    const problem = creditProblem(amount, reason, invoice.outstanding)
    if (problem) return setFault(problem)
    const out = await writes.credit(invoice.id, { reason_note: reason.trim(), ...(amount.trim() ? { amount: amount.trim() } : {}) })
    if (out.error) return setFault(out.error)
    onDone({ title: 'Credit note added', rec: invoiceName(invoice) })
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Fault text={fault} />
      <Note plain size="body">
        {usd(invoice.outstanding)} is outstanding on {invoiceName(invoice)}. A credit note lowers it; leave the amount empty to credit all of it.
      </Note>
      <Fields>
        <Field label="Amount (USD)" hint="Empty credits the whole outstanding balance." wide>
          <Input label="Credit amount" mono value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Reason" wide>
          <Textarea field label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Fields>
      <Actions onCancel={onCancel} verb="Add credit note" busy={busy} />
    </form>
  )
}
