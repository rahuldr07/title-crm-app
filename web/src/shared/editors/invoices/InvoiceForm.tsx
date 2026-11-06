import type { ToastSpec } from '@/shared/lib/toastSpec'
import { useWatch } from 'react-hook-form'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { useSession } from '@/domain/auth/SessionProvider'
import { useClients } from '@/domain/company/clients'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { draftFor, draftOn, invoicesNow } from '@/domain/invoices/invoices'
import { issueInvoice } from '@/domain/invoices/invoiceWrites'
import { fmtDate, isDate, iso, money, monthLabel, parseDate, TZ } from '@/shared/lib/format'
import type { Client, Invoice } from '@/data/types'
import { billableFirst, dateWhy, issueWhy } from './billableFirst'
import { invoiceSchema } from './invoiceSchema'
import { InvoiceLines } from './InvoiceLines'

const typedDraft = (client: Client, all: Invoice[]) => {
  const d = draftFor(client, all)
  return { cl: d.cl, issued: d.issued ? fmtDate(d.issued) : '' }
}

const span = (orders: { at: Date }[]) => {
  if (!orders.length) return ''
  const days = orders.map((o) => +o.at)
  const [a, b] = [new Date(Math.min(...days)), new Date(Math.max(...days))]
  return iso(a) === iso(b) ? `on ${fmtDate(a)}` : `${fmtDate(a)} to ${fmtDate(b)}`
}

export function InvoiceForm({
  client: wanted,
  onCancel,
  onDone,
}: {
  client: string
  onCancel: () => void
  onDone: (toast: ToastSpec) => void
}) {
  const { me } = useSession()
  const clients = useClients()
  useInvoiceStore()
  const all = invoicesNow(clients)
  const first = billableFirst(clients, all, wanted)
  const emptyDay = (name: string) => {
    const c = clients.find((x) => x.n === name)
    return c ? dateWhy(c, all) : null
  }
  const form = useZodForm(invoiceSchema(emptyDay), first ? typedDraft(first, all) : { cl: '', issued: '' })
  const alert = useFormAlert()
  const [cl, issued] = useWatch({ control: form.control, name: ['cl', 'issued'] })
  const client = clients.find((c) => c.n === cl)
  const day = parseDate(issued)
  const draft = draftOn(cl, isDate(day) ? day : null, all)

  const pick = (name: string) => {
    const next = clients.find((c) => c.n === name)
    if (!next) return
    form.reset(typedDraft(next, all), { keepDefaultValues: true })
    alert.clear()
  }

  return (
    <Form
      form={form}
      onSubmit={(d) => {
        const saved = issueInvoice(me, d)
        if (saved.refused) return alert.fail(saved.refused)
        onDone({ title: `${saved.id ?? 'The invoice'} issued to ${d.cl}`, rec: saved.id ?? d.cl, text: `${money(draft.amt)} for ${draft.orders.length} orders. Send it from its row.` })
      }}
    >
      <Fields>
        <Field label="Client" name="cl">
          <Combobox field value={cl} onChange={pick} options={clients.map((c) => [c.n, c.n] as const)} />
        </Field>
        <Field label="Issued" name="issued" hint={(client && dateWhy(client, all)) ?? 'One invoice a month per client; the day sets the month and bills what was delivered by then.'}>
          <DatePicker field zone={TZ} />
        </Field>
      </Fields>
      <Note size="body" top={14} bottom={8}>
        {draft.orders.length
          ? `${draft.orders.length} delivered order${draft.orders.length === 1 ? '' : 's'} ${span(draft.orders)}, at the price on each order.`
          : `${cl || 'No client'} · nothing delivered is waiting to be invoiced${isDate(day) ? ` up to ${fmtDate(day)}` : ''}.`}
      </Note>
      <InvoiceLines lines={draft.lines} emptyText="No delivered orders are waiting for this client. Orders appear here once they are sent." />
      <Note size="body" top={10}>
        {cl || 'No client'} · {isDate(day) ? monthLabel(day) : 'no month yet'} · <b className="font-mono tabular-nums">{money(draft.amt)}</b>
      </Note>
      <FormAlert alert={alert} margin="12px 0 0" />
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit {...blockedBy(client && issueWhy(client, all))}>
          Issue invoice
        </Btn>
      </FormActions>
    </Form>
  )
}
