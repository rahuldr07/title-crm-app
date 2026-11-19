import { useWatch } from 'react-hook-form'
import type { z } from 'zod/mini'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Field, Fields, Form, FormAlert } from '@/shared/ui/Form'
import { Checkbox } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { contactSchema } from './leadForms'

type ContactFields = z.output<typeof contactSchema>

const CONTACT_FIELDS: [id: string, label: string, key: 'n' | 'role' | 'e' | 'p', type: 'text' | 'email' | 'tel', placeholder: string][] = [
  ['ct-n', 'Name', 'n', 'text', ''],
  ['ct-r', 'Role', 'role', 'text', 'e.g. places the orders'],
  ['ct-e', 'Email', 'e', 'email', ''],
  ['ct-p', 'Phone', 'p', 'tel', ''],
]

export function ContactForm({ id, initial, onSave }: { id: string; initial: ContactFields; onSave: (d: ContactFields) => string | null }) {
  const form = useZodForm(contactSchema, initial)
  const main = useWatch({ control: form.control, name: 'main' })
  const alert = useFormAlert()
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
        {CONTACT_FIELDS.map(([fid, lbl, key, type, ph]) => (
          <Field key={fid} label={lbl} name={key} deps={key === 'e' ? ['n'] : undefined}>
            <Input field id={fid} type={type} placeholder={ph} />
          </Field>
        ))}
      </Fields>
      <Field
        layout="wrap"
        style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 'var(--text-sm)', marginTop: 14 }}
        label={<>{' '}Main contact for this company</>}
      >
        <Checkbox field checked={main} onChange={(e) => form.setValue('main', e.target.checked, { shouldDirty: true })} />
      </Field>
    </Form>
  )
}
