import { useStageName } from '@/domain/company/naming'
import { useWatch } from 'react-hook-form'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert, ReadOnly } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import type { OpeningDraft } from '@/features/hrms/recruitment/hiring'
import { now } from '@/shared/lib/clock'
import { fmtDate } from '@/shared/lib/format'
import { useDepartments } from '@/domain/company/departments'
import { useStaff } from '@/domain/people/roster'
import { Note } from '@/shared/ui/Layout'
import { openingSchema } from './openingSchema'

const TYPES = ['Full time', 'Part time', 'Contract', 'Intern'] as const

export function OpeningForm({
  raisedBy,
  onSubmit,
  onCancel,
}: {
  raisedBy: string
  onSubmit: (draft: OpeningDraft) => string | null
  onCancel?: () => void
}) {
  const depts = useDepartments()
  const staff = useStaff()
  const stageName = useStageName()
  const form = useZodForm(openingSchema, { title: '', dep: depts[0]?.n ?? '', seats: '1', type: TYPES[0], why: '' })
  const alert = useFormAlert()
  const [dep, seats] = useWatch({ control: form.control, name: ['dep', 'seats'] })

  const n = Number(seats)
  const inDept = staff.filter((s) => s.dep.includes(dep) && s.active !== false).length

  return (
    <Form
      form={form}
      onSubmit={({ title, dep, seats, type, why }) => {
        const refused = onSubmit({ title, dep, n: seats, type, by: raisedBy, why })
        if (refused) alert.fail(refused)
      }}
    >
      <FormAlert alert={alert} title="Not opened" bottom={14} />
      <Fields>
        <Field label="Title" wide name="title" hint="What a candidate sees, so name the work and the states it covers.">
          <Input field id="no-title" placeholder="Title searcher — PA and NJ" autoComplete="off" />
        </Field>

        <Field
          label="Department"
          name="dep"
          hint={
            <>
              {inDept} {inDept === 1 ? 'person works' : 'people work'} {stageName(dep)} today.
            </>
          }
        >
          <Select field id="no-dep" options={depts.map((d) => [d.n, stageName(d.n)] as const)} />
        </Field>

        <Field
          label="Seats"
          name="seats"
          hint={
            n >= 1 && Number.isInteger(n)
              ? `${stageName(dep)} would go from ${inDept} to ${inDept + n}.`
              : 'How many people this opening is for.'
          }
        >
          <Input field mono id="no-seats" type="number" min={1} max={50} />
        </Field>

        <Field label="Employment" name="type">
          <Select field id="no-type" options={TYPES.map((t) => [t, t] as const)} />
        </Field>

        <Field label="Raised by" as="text">
          <ReadOnly>{raisedBy}</ReadOnly>
        </Field>
      </Fields>

      <Field
        label="Why this opening exists"
        name="why"
        style={{ marginTop: 15 }}
        hint="The case for the headcount. It stays on the opening, so the reason is still there when the approval is looked at again."
      >
        <Textarea
          field
          id="no-why"
          placeholder="Volume from MGR has grown faster than Search can absorb; this is the department the reports keep flagging."
        />
      </Field>

      <FormActions>
        {onCancel ? (
          <Btn variant="outline" onClick={onCancel}>
            Cancel
          </Btn>
        ) : null}
        <Btn submit>Add the opening</Btn>
      </FormActions>

      <Note size="label" top={12}>
        Opens {fmtDate(now())} under {raisedBy}, with no candidates against it yet.
      </Note>
    </Form>
  )
}
