import { Btn } from '@/shared/ui/Button'
import { Field, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select, Textarea } from '@/shared/ui/Controls'
import { QC_CRITERIA } from '@/domain/quality/quality'
import { defectSchema } from './defectSchema'

export function DefectForm({
  onCancel,
  onSubmit,
}: {
  onCancel: () => void
  onSubmit: (criterion: string, note: string) => string | null
}) {
  const form = useZodForm(defectSchema, { criterion: QC_CRITERIA[0]?.[0] ?? '', note: '' })
  const alert = useFormAlert()

  return (
    <Form
      form={form}
      onSubmit={({ criterion, note }) => {
        const refused = onSubmit(criterion, note)
        if (refused) alert.fail(refused)
      }}
    >
      <FormAlert alert={alert} bottom={12} />
      <Field label="Which criterion" name="criterion">
        <Select field options={QC_CRITERIA.map(([name]) => [name, name] as const)} />
      </Field>

      <Field
        label="What was wrong"
        hint="A defect without a reason teaches nobody anything — this is the line that appears on the Quality report."
        name="note"
      >
        <Textarea field rows={3} placeholder="Book/Page transposed from the index" />
      </Field>

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Log it</Btn>
      </FormActions>
    </Form>
  )
}
