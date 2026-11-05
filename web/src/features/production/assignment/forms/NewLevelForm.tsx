import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { newLevelSchema } from './newLevelSchema'

export function NewLevelForm({ onAdd, onCancel }: { onAdd: (name: string) => string | null; onCancel: () => void }) {
  const form = useZodForm(newLevelSchema, { name: '' })
  const alert = useFormAlert()
  return (
    <Form
      form={form}
      onSubmit={({ name }) => {
        const refused = onAdd(name)
        if (refused) alert.fail(refused)
      }}
    >
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        <Field label="Level name" wide name="name">
          <Input field id="lv-n" placeholder="Senior searchers, PA and NJ" autoComplete="off" />
        </Field>
      </Fields>
      <Note top={12}>Name it for what it covers. It starts covering nothing until you choose its products and states.</Note>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add level</Btn>
      </FormActions>
    </Form>
  )
}
