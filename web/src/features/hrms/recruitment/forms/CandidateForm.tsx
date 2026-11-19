import { useStageName } from '@/domain/company/naming'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import type { CandidateDraft } from '@/features/hrms/recruitment/hiring'
import type { Opening } from '@/data/types'
import { candidateSchema } from './candidateSchema'

const SOURCES = ['Naukri', 'Referral', 'Walk-in', 'Agency', 'LinkedIn'] as const

export function CandidateForm({
  openings,
  job,
  onSubmit,
  onCancel,
}: {
  openings: readonly Opening[]
  job: string
  onSubmit: (draft: CandidateDraft) => string | null
  onCancel: () => void
}) {
  const stageName = useStageName()
  const form = useZodForm(candidateSchema(openings), { n: '', job: openings.some((o) => o.id === job) ? job : (openings[0]?.id ?? ''), exp: '0', src: SOURCES[0], note: '' })
  const alert = useFormAlert()
  return (
    <Form
      form={form}
      onSubmit={(d) => {
        const refused = onSubmit(d)
        if (refused) alert.fail(refused)
      }}
    >
      <FormAlert alert={alert} title="Not added" bottom={14} />
      <Fields>
        <Field label="Name" wide name="n">
          <Input field id="nc-n" autoComplete="off" />
        </Field>
        <Field label="Applied for" name="job">
          <Select field id="nc-job" options={openings.map((o) => [o.id, `${o.title} · ${stageName(o.dep)}`] as const)} />
        </Field>
        <Field label="Years of experience" name="exp">
          <Input field mono id="nc-exp" type="number" min={0} max={50} />
        </Field>
        <Field label="Source" name="src">
          <Select field id="nc-src" options={SOURCES.map((s) => [s, s] as const)} />
        </Field>
      </Fields>
      <Field label="Note" name="note" style={{ marginTop: 15 }} hint="What the next interviewer should know." optional>
        <Textarea field id="nc-note" />
      </Field>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add to Applied</Btn>
      </FormActions>
    </Form>
  )
}
