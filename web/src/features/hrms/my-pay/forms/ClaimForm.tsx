import { z } from 'zod/mini'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Input } from '@/shared/ui/Input'
import { Note } from '@/shared/ui/Layout'
import { filled, numberFrom } from '@/shared/lib/forms'
import { now } from '@/shared/lib/clock'
import { currentDateFormat, fmtDate, isDate, parseDate, toIst, TZ2 } from '@/shared/lib/format'

const claimSchema = z.object({
  what: filled('Say what the money was spent on.'),
  amt: numberFrom(Number).check(z.gt(0, 'An amount in rupees above zero.')),
  day: z.string().check(z.refine((v) => isDate(parseDate(v)), { error: () => `Write the day as ${currentDateFormat()}.` })),
  order: z.string().check(z.trim()),
  receipt: z.string().check(z.trim()),
})

export interface ClaimInput {
  what: string
  amt: number
  day: string
  order: string
  receipt: string
}

export function ClaimForm({ month, approver, onSubmit, onCancel }: { month: string; approver: string | null; onSubmit: (claim: ClaimInput) => string | null; onCancel: () => void }) {
  const form = useZodForm(claimSchema, { what: '', amt: '', day: fmtDate(toIst(now())), order: '', receipt: '' })
  const alert = useFormAlert()
  return (
    <Form
      form={form}
      onSubmit={(claim) => {
        const refused = onSubmit(claim)
        if (refused) alert.fail(refused)
      }}
    >
      <FormAlert alert={alert} title="Not sent" bottom={14} />
      <Fields>
        <Field label="What it was for" wide name="what" hint="For example: county copy fees, Cambria.">
          <Input field id="cl-what" autoComplete="off" />
        </Field>
        <Field label="Amount" name="amt">
          <Input field id="cl-amt" inputMode="decimal" prefix="₹" />
        </Field>
        <Field label="When you paid" name="day">
          <DatePicker field id="cl-day" zone={TZ2} max={toIst(now())} />
        </Field>
        <Field label="Order number (optional)" name="order">
          <Input field id="cl-order" autoComplete="off" placeholder="4193528-1" />
        </Field>
        <Field label="Receipt or bill number (optional)" name="receipt">
          <Input field id="cl-receipt" autoComplete="off" />
        </Field>
      </Fields>
      <Note top={10}>Once approved it is paid back on your {month} payslip, on top of your salary and not taxed. Keep the paper receipt until it is paid.</Note>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>{approver ? `Send to ${approver}` : 'Send'}</Btn>
      </FormActions>
    </Form>
  )
}
