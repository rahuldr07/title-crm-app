import type { z } from 'zod/mini'
import { LSTATUS } from '@/data/budget'
import type { Lead } from '@/data/types'
import { useStaff } from '@/domain/people/roster'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Field, Fields, Form, FormAlert } from '@/shared/ui/Form'
import { Combobox } from '@/shared/ui/Combobox'
import { Input, Select } from '@/shared/ui/Controls'
import { leadSchema } from './leadForms'

type LeadFields = z.output<typeof leadSchema>

export function LeadForm({ id, initial, onSave }: { id: string; initial: LeadFields; onSave: (d: LeadFields) => string | null }) {
  const form = useZodForm(leadSchema, initial)
  const alert = useFormAlert()
  const staff = useStaff()
  return (
    <Form
      id={id}
      form={form}
      onSubmit={(d) => {
        const refused = onSave(d)
        if (refused) alert.fail(refused)
      }}
    >
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        <Field label="Company" wide name="co">
          <Input field id="ld-c" />
        </Field>
        <Field label="Location" name="loc">
          <Input field id="ld-l" placeholder="City, state" />
        </Field>
        <Field label="Status" name="st">
          <Select field id="ld-s" options={Object.entries(LSTATUS).map(([k, v]) => [k as Lead['st'], v[0]] as const)} />
        </Field>
        <Field label="Owner" wide name="own">
          <Combobox field id="ld-o" options={staff.filter((s) => s.active !== false).map((s) => [s.id, s.n] as const)} />
        </Field>
      </Fields>
    </Form>
  )
}
