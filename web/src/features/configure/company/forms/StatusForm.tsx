import { Btn } from '@/shared/ui/Button'
import { Field, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Checkbox, Input } from '@/shared/ui/Controls'
import { bookRefusal, useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import { isDuplicateName } from '@/shared/lib/forms'
import { removeStatus, saveStatus, useStatuses } from '@/domain/company/statuses'
import { useSession } from '@/domain/auth/SessionProvider'
import { Note } from '@/shared/ui/Layout'
import { statusSchema } from './statusSchema'

export function StatusForm({
  statusKey,
  onCancel,
  onDone,
}: {
  statusKey?: string | undefined
  onCancel: () => void
  onDone: (message: string) => void
}) {
  const { me } = useSession()
  const statuses = useStatuses()
  const { server, statusDetail } = useBook()
  const writes = useBookWrites()
  const held = statusKey ? statusDetail[statusKey] : undefined
  const cur = statusKey ? statuses.find(([k]) => k === statusKey)?.[1] : null
  const form = useZodForm(
    statusSchema((n) => isDuplicateName(statuses, n, ([, v]) => v[0], ([k]) => k === statusKey)),
    {
      name: cur?.[0] ?? '',
      colour: cur?.[1] ?? '#6366F1',
      pauses: held?.pauses_clock ?? false,
      reason: held?.needs_reason ?? false,
    },
  )
  const alert = useFormAlert()

  return (
    <Form
      form={form}
      onSubmit={({ name, colour, pauses, reason }) => {
        if (server && held) {
          const denied = bookRefusal('manageWorkflow', 'settings.workflow.manage', 'Changing the order statuses')
          if (denied) return alert.fail(denied)
          void writes
            .saveStatus(held.id, { name, pauses_clock: pauses, needs_reason: reason })
            .then((failed) => (failed ? alert.fail(failed) : onDone(`${name} saved`)))
          return
        }
        const refused = saveStatus(me, name, colour, statusKey)
        if (refused) return alert.fail(refused)
        onDone(statusKey ? `${name} saved` : `${name} added`)
      }}
    >
      <FormAlert alert={alert} bottom={14} />

      <Field label="Name" name="name">
        <Input field id="stName" placeholder="e.g. Awaiting county" autoComplete="off" />
      </Field>

      <Field
        label="Colour"
        name="colour"
        hint="Used on the board and in every status chip. Colour is never the only signal — the name is always shown beside it."
      >
        <Input field id="stCol" type="color" style={{ width: 90, padding: 4 }} disabled={server} />
      </Field>

      {server ? (
        <>
          <Field layout="wrap" name="pauses" label={<>{' '}Pauses the turnaround clock while an order is here</>}>
            <Checkbox field />
          </Field>
          <Field layout="wrap" name="reason" label={<>{' '}Asks for a reason when an order moves here</>}>
            <Checkbox field />
          </Field>
          <Note top={8}>The server keeps the name and these two rules. The colour stays in this browser’s seed data.</Note>
        </>
      ) : null}

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>{statusKey ? 'Save' : 'Add status'}</Btn>
      </FormActions>
    </Form>
  )
}

export function StatusDelete({
  statusKey,
  name,
  used,
  onCancel,
  onSee,
  onDone,
}: {
  statusKey: string
  name: string
  used: number
  onCancel: () => void
  onSee: () => void
  onDone: (message: string) => void
}) {
  const { me } = useSession()
  if (used) {
    return (
      <>
        <Note plain size="body">
          <b>
            {used} order{used === 1 ? ' is' : 's are'}
          </b>{' '}
          sitting in {name} right now.
        </Note>
        <Note>
          Deleting it would leave {used === 1 ? 'that order' : 'those orders'} pointing at nothing.
          Move {used === 1 ? 'it' : 'them'} first, then delete the status.
        </Note>
        <FormActions>
          <Btn variant="outline" onClick={onCancel}>
            Close
          </Btn>
          <Btn onClick={onSee}>See {used === 1 ? 'it' : 'them'}</Btn>
        </FormActions>
      </>
    )
  }

  return (
    <>
      <Note plain size="body">Nothing is using it, so nothing breaks.</Note>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Keep it
        </Btn>
        <Btn
          variant="destructive"
          onClick={() => {
            onDone(removeStatus(me, statusKey) ?? `${name} deleted`)
          }}
        >
          Delete
        </Btn>
      </FormActions>
    </>
  )
}
