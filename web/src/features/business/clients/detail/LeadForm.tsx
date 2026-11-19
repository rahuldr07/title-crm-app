import type { z } from 'zod/mini'
import { useWatch } from 'react-hook-form'
import { LSTATUS } from '@/data/budget'
import type { Lead } from '@/data/types'
import { useStaff } from '@/domain/people/roster'
import { useSession } from '@/domain/auth/SessionProvider'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Field, Fields, Form, FormAlert } from '@/shared/ui/Form'
import { Combobox } from '@/shared/ui/Combobox'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { leadSchema } from './leadForms'

export function LeadForm({
  id,
  initial,
  onSave,
}: {
  id: string
  initial: z.input<typeof leadSchema>
  onSave: (d: z.output<typeof leadSchema>) => string | null
}) {
  const form = useZodForm(leadSchema, initial)
  const { can } = useSession()
  const alert = useFormAlert()
  const staff = useStaff()
  const st = useWatch({ control: form.control, name: 'st' })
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
        {st === 'lost' && initial.st !== 'lost' ? (
          <Field label="Why it was lost" wide name="lost" hint="Kept on the lead and added to its notes.">
            <Input field id="ld-why" placeholder="For example: went with a cheaper vendor" />
          </Field>
        ) : null}
        <Field label="Owner" wide name="own">
          <Combobox
            field
            id="ld-o"
            options={staff
              .filter((s) => s.active !== false || s.id === initial.own)
              .map((s) => [s.id, s.active === false ? `${s.n} (disabled)` : s.n] as const)}
          />
        </Field>
        {can('pricing') ? (
          <Field label="Deal value (USD)" name="deal">
            <Input field mono id="ld-d" type="number" step="1" min="0" />
          </Field>
        ) : null}
      </Fields>
    </Form>
  )
}
