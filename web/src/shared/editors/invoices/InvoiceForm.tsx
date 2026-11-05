import type { ToastSpec } from '@/shared/lib/toastSpec'
import { useWatch } from 'react-hook-form'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { Input } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { useSession } from '@/domain/auth/SessionProvider'
import { useClients } from '@/domain/company/clients'
import { draftFor, invoicesNow, perOrderRate, unbilledOrders } from '@/domain/invoices/invoices'
import { issueInvoice } from '@/domain/invoices/invoiceWrites'
import { fmtDate, isDate, money, monthLabel, parseDate, TZ } from '@/shared/lib/format'
import type { Client, Invoice } from '@/data/types'
import { billableFirst, dateFix, dateWhy, issueWhy } from './billableFirst'
import { invoiceSchema } from './invoiceSchema'

const typedDraft = (client: Client, all: Invoice[]) => {
  const d = draftFor(client, all)
  return { cl: d.cl, issued: d.issued ? fmtDate(d.issued) : '', orders: String(d.orders), amt: d.amt.toFixed(2) }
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
  const all = invoicesNow(clients)
  const first = billableFirst(clients, all, wanted)
  const emptyDay = (name: string) => {
    const c = clients.find((x) => x.n === name)
    return c ? dateFix(c, all) : null
  }
  const form = useZodForm(invoiceSchema(emptyDay), first ? typedDraft(first, all) : { cl: '', issued: '', orders: '', amt: '' })
  const alert = useFormAlert()
  const [cl, issued, amt] = useWatch({ control: form.control, name: ['cl', 'issued', 'amt'] })
  const client = clients.find((c) => c.n === cl)
  const day = parseDate(issued)

  const pick = (name: string) => {
    const next = clients.find((c) => c.n === name)
    if (!next) return
    form.reset(typedDraft(next, all), { keepDefaultValues: true })
    alert.clear()
  }

  return (
    <Form
      form={form}
      onSubmit={(draft) => {
        const saved = issueInvoice(me, draft)
        if (saved.refused) return alert.fail(saved.refused)
        onDone({ title: `${saved.id ?? 'The invoice'} issued to ${draft.cl}`, rec: saved.id ?? draft.cl, text: `${money(draft.amt)}. Send it from its row.` })
      }}
    >
      <Fields>
        <Field label="Client" name="cl">
          <Combobox field value={cl} onChange={pick} options={clients.map((c) => [c.n, c.n] as const)} />
        </Field>
        <Field
          label="Issued"
          name="issued"
          hint={(client && dateWhy(client, all)) ?? 'One invoice a month per client; the day sets the month.'}
        >
          <DatePicker field zone={TZ} />
        </Field>
        <Field
          label="Orders"
          name="orders"
          hint={client ? `${unbilledOrders(client, all).toLocaleString()} unbilled` : undefined}
        >
          <Input field mono type="number" step="1" min="0" />
        </Field>
        <Field
          label="Amount (USD)"
          name="amt"
          hint={client ? `${money(perOrderRate(client.n, all))} an order on past invoices` : undefined}
        >
          <Input field mono inputMode="decimal" prefix="$" autoComplete="off" />
        </Field>
      </Fields>
      <Note size="body" top={14}>
        {cl || 'No client'} · {isDate(day) ? monthLabel(day) : 'no month yet'} · {money(Number(amt) || 0)}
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
