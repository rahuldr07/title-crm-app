import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { money, r2 } from '@/shared/lib/format'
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
  const form = useZodForm(paymentSchema, { amount: balance(invoice).toFixed(2) })
  const alert = useFormAlert()
  const { me } = useSession()

  return (
    <Form
      form={form}
      onSubmit={({ amount }) => {
        const refused = recordPayment(me, invoice.id, amount)
        if (refused) return alert.fail(refused)
        const left = r2(balance(invoice) - amount)
        onDone(
          left > 0
            ? { title: `${money(amount)} recorded`, rec: invoice.id, text: `${money(left)} still owed on ${invoice.id}.` }
            : { title: `${invoice.id} is paid in full`, rec: invoice.id, text: `${money(amount)} recorded.` },
        )
      }}
    >
      <Note size="body" plain>
        {invoice.cl} · {invoice.m} · {money(balance(invoice))} owed of {money(invoice.amt)}.
      </Note>
      <Fields>
        <Field label="Amount received" hint="Held for this session until the server accepts writes." name="amount">
          <Input field mono type="number" step="0.01" min="0" />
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
