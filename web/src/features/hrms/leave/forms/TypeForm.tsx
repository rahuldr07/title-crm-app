import type { LeaveType } from '@/data/types'
import { Field, Fields, Form, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Checkbox } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { earnsMonthly } from '@/domain/leave/balance'
import { typeSchema } from './typeSchema'

export function TypeForm({
  id,
  initial,
  onSubmit,
}: {
  id: string
  initial: LeaveType
  onSubmit: (d: LeaveType) => string | null
}) {
  const form = useZodForm(typeSchema, {
    n: initial.n,
    annual: String(initial.annual),
    carry: String(initial.carry),
    d: initial.d,
    enc: !!initial.enc,
  })
  const alert = useFormAlert()
  return (
    <Form
      id={id}
      form={form}
      onSubmit={(values) => {
        const refused = onSubmit({ ...initial, ...values })
        if (refused) alert.fail(refused)
      }}
    >
      <Fields>
        <Field label="Name" wide name="n">
          <Input field id="lt-n" />
        </Field>
        <Field label="Days a year" hint={earnsMonthly(initial) ? 'Set by Leave days per month in the policy.' : 'Zero means it is earned rather than granted, like comp-off.'} name="annual">
          <Input field mono id="lt-a" type="number" min={0} readOnly={earnsMonthly(initial)} />
        </Field>
        <Field label="Carries over" name="carry">
          <Input field mono id="lt-c" type="number" min={0} />
        </Field>
      </Fields>
      <Field label="How it behaves" name="d">
        <Input field id="lt-d" placeholder="What somebody reading the balance needs to know" />
      </Field>
      <Field
        layout="wrap"
        name="enc"
        style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 'var(--text-sm)', marginTop: 12 }}
        label={<>{' '}Encashable when somebody leaves</>}
      >
        <Checkbox field />
      </Field>
      <FormAlert alert={alert} margin="10px 0 0" />
    </Form>
  )
}
