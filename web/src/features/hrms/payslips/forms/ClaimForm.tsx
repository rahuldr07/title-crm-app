import { z } from 'zod/mini'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { filled, numberFrom } from '@/shared/lib/forms'

const claimSchema = z.object({
  what: filled('Say what the money was spent on.'),
  amt: numberFrom(Number).check(z.gt(0, 'An amount in rupees above zero.')),
})

export function ClaimForm({ month, onSubmit, onCancel }: { month: string; onSubmit: (what: string, amt: number) => string | null; onCancel: () => void }) {
  const form = useZodForm(claimSchema, { what: '', amt: '' })
  const alert = useFormAlert()
  return (
    <Form
      form={form}
      onSubmit={({ what, amt }) => {
        const refused = onSubmit(what, amt)
        if (refused) alert.fail(refused)
      }}
    >
      <FormAlert alert={alert} title="Not sent" bottom={14} />
      <Fields>
        <Field label="What it was for" wide name="what" hint="For example: county copy fees, Cambria.">
          <Input field id="cl-what" autoComplete="off" />
        </Field>
        <Field label="Amount" name="amt">
          <Input field mono id="cl-amt" type="number" min={1} step={1} prefix="₹" />
        </Field>
      </Fields>
      <Note top={10}>Once approved it is paid back on your {month} payslip, on top of your salary and not taxed. Keep the receipt.</Note>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Send for approval</Btn>
      </FormActions>
    </Form>
  )
}
