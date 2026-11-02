import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Form, FormActions } from '@/shared/ui/Form'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select, Textarea } from '@/shared/ui/Controls'
import { UPDKIND } from '@/data/production'
import type { Update } from '@/data/types'
import { updateSchema } from './updateSchema'

const KINDS = Object.keys(UPDKIND) as Update['kind'][]

export function UpdateForm({
  onCancel,
  onSubmit,
}: {
  onCancel: () => void
  onSubmit: (kind: Update['kind'], body: string) => void
}) {
  const form = useZodForm(updateSchema, { kind: KINDS[0] ?? 'Note', body: '' })

  return (
    <Form form={form} onSubmit={({ kind, body }) => onSubmit(kind, body)}>
      <Field
        label="What kind"
        hint="Handover and Blocked are the two anyone else actually reads."
        name="kind"
      >
        <Select field options={KINDS.map((k) => [k, k] as const)} />
      </Field>

      <Field label="What happened" name="body">
        <Textarea field rows={4} placeholder="Enough that someone picking this up tomorrow does not have to ask you" />
      </Field>

      <Banner kind="b" icon="⚑" top={10}>
        Once posted this cannot be edited or removed. An update you can quietly change afterwards is
        not a record of anything.
      </Banner>

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Post it</Btn>
      </FormActions>
    </Form>
  )
}
