import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { DatePicker } from '@/shared/ui/DatePicker'
import { fmtDate, money, r2, TZ } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { recordPayment } from '@/domain/invoices/invoiceWrites'
import { useSession } from '@/domain/auth/SessionProvider'
import { balance } from '@/domain/invoices/invoices'
import type { Invoice } from '@/data/types'
import { paymentSchema } from './paymentSchema'

export function PaymentForm({
  invoice,
  onCancel,
  onDone,
}: {
  invoice: Invoice
  onCancel: () => void
  onDone: (toast: ToastSpec) => void
}) {
  const form = useZodForm(paymentSchema, { amount: balance(invoice).toFixed(2), on: fmtDate(now()), ref: '' })
  const alert = useFormAlert()
  const { me } = useSession()

  return (
    <Form
      form={form}
      onSubmit={({ amount, on, ref }) => {
        const refused = recordPayment(me, invoice.id, amount, on, ref)
        if (refused) return alert.fail(refused)
        const left = r2(balance(invoice) - amount)
        onDone(
          left > 0
            ? { title: `${money(amount)} recorded`, rec: invoice.id, text: `Received ${fmtDate(on)} ${TZ}. ${money(left)} still owed.` }
            : { title: `${invoice.id} is paid in full`, rec: invoice.id, text: `${money(amount)} received ${fmtDate(on)} ${TZ}.` },
        )
      }}
    >
      <Note size="body" bottom={14}>
        {invoice.cl} · {invoice.m} · {money(balance(invoice))} owed of {money(invoice.amt)}.
      </Note>
      <Fields>
        <Field label="Amount received" hint="The whole balance, or less for a part payment." name="amount">
          <Input field mono inputMode="decimal" prefix="$" autoComplete="off" />
        </Field>
        <Field label="Received on" name="on">
          <DatePicker field zone={TZ} />
        </Field>
        <Field label="Reference" hint="Cheque or transfer number, shown on the client’s statement. Optional." name="ref">
          <Input field autoComplete="off" />
        </Field>
      </Fields>
      <FormAlert alert={alert} margin="12px 0 0" />
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Record</Btn>
      </FormActions>
    </Form>
  )
}
