import { z } from 'zod/mini'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { filled } from '@/shared/lib/forms'

interface Choice {
  key: string
  name: string
  needsReason: boolean
}

const moveSchema = z.object({ to: z.string().check(z.minLength(1, 'Choose where it goes.')), reason: z.string(), note: z.string() })
const reasonSchema = z.object({ to: z.string(), reason: filled('A reason is required.'), note: z.string() })

type Submit = (to: string, reason: string, note: string) => Promise<string | null>

function Reasoned({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <Field label="Reason" name="reason" wide>
        <Textarea field label="Reason" />
      </Field>
      <Field label="Note" name="note" wide hint="Optional. Kept with the order’s history.">
        <Textarea field label="Note" />
      </Field>
      {children}
    </>
  )
}

export function MoveForm({ order, choices, onCancel, onSubmit }: { order: string; choices: readonly Choice[]; onCancel: () => void; onSubmit: Submit }) {
  const form = useZodForm(moveSchema, { to: choices[0]?.key ?? '', reason: '', note: '' })
  const alert = useFormAlert()
  return (
    <Form
      form={form}
      guard={false}
      onSubmit={({ to, reason, note }) => {
        const picked = choices.find((c) => c.key === to)
        if (picked?.needsReason && !reason.trim()) return alert.fail(`Moving ${order} to ${picked.name} needs a reason, so the next person knows why it stopped.`)
        void onSubmit(to, reason, note).then((failed) => failed && alert.fail(failed))
      }}
    >
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        <Field label="Move to" name="to" wide>
          <Select field label="Move to" options={choices.map((c) => [c.key, c.needsReason ? `${c.name} (asks for a reason)` : c.name] as const)} />
        </Field>
        <Reasoned />
      </Fields>
      <Note top={4}>The server checks that nobody moved {order} after you opened it, and tells you if they did.</Note>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Move</Btn>
      </FormActions>
    </Form>
  )
}

export function ReasonForm({
  verb,
  hint,
  choices,
  onCancel,
  onSubmit,
}: {
  verb: string
  hint: string
  choices?: readonly Choice[]
  onCancel: () => void
  onSubmit: Submit
}) {
  const form = useZodForm(reasonSchema, { to: '', reason: '', note: '' })
  const alert = useFormAlert()
  return (
    <Form
      form={form}
      guard={false}
      onSubmit={({ to, reason, note }) => void onSubmit(to, reason, note).then((failed) => failed && alert.fail(failed))}
    >
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        {choices ? (
          <Field label="Reopen into" name="to" wide>
            <Select field label="Reopen into" options={[['', 'The last main status'], ...choices.map((c) => [c.key, c.name] as const)]} />
          </Field>
        ) : null}
        <Reasoned />
      </Fields>
      <Note top={4}>{hint}</Note>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Back
        </Btn>
        <Btn submit variant={verb === 'Cancel order' ? 'destructive' : 'primary'}>
          {verb}
        </Btn>
      </FormActions>
    </Form>
  )
}
