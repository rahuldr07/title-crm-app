import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { costSchema } from './costSchema'

export function CostForm({
  onCancel,
  onSubmit,
}: {
  onCancel: () => void
  onSubmit: (what: string, amount: number) => string | null
}) {
  const form = useZodForm(costSchema, { what: '', amount: '' })
  const alert = useFormAlert()

  return (
    <Form
      form={form}
      onSubmit={({ what, amount }) => {
        const refused = onSubmit(what, amount)
        if (refused) alert.fail(refused)
      }}
    >
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        <Field label="What for" name="what">
          <Input field placeholder="County copy fee" />
        </Field>
        <Field label="Amount" name="amount">
          <Input field mono type="number" step="0.01" min="0" placeholder="12.50" />
        </Field>
      </Fields>
      <Note top={4}>
        Pass-through costs are billed on at cost. They do not touch the product fee.
      </Note>

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add</Btn>
      </FormActions>
    </Form>
  )
}
