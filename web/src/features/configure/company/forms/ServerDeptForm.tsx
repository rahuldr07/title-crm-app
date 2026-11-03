import { Refusal } from '@/shared/lib/refusal'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { useStageName } from '@/domain/company/naming'
import { isDuplicateName } from '@/shared/lib/forms'
import { useStaffBook, staffRefusal } from '@/domain/people/staffBook'
import { useStaffWrites, useStaffWritesPending } from '@/domain/people/useStaffServer'
import { useConfirm } from '@/shared/ui/Confirm'
import { useStepUp } from '@/shared/editors/StepUp'
import { serverDeptSchema } from './serverDeptSchema'
import { blockedBy } from '@/shared/lib/buttonProps'
import type { ToastSpec } from '@/shared/lib/toastSpec'

export function ServerDeptForm({ id, onCancel, onDone, onRemove }: { id?: string | undefined; onCancel: () => void; onDone: (spec: ToastSpec) => void; onRemove: (id: string) => void }) {
  const book = useStaffBook()
  const writes = useStaffWrites()
  const pending = useStaffWritesPending()
  const stageName = useStageName()
  const alert = useFormAlert()
  const d = book.wireDepartments.find((x) => x.id === id)
  const form = useZodForm(
    serverDeptSchema((name) => isDuplicateName(book.wireDepartments, name, (x) => x.name, (x) => x.id === id)),
    { n: d?.name ?? '', desc: d?.description ?? '', auto: d?.is_auto_assigned === false ? '0' : '1', pair: d?.qc_of_department_id ?? '' },
  )
  const refused = staffRefusal('manageDepartments', id ? 'Saving this department' : 'Adding a department')
  const fixed = !!d?.is_builtin
  const others = book.wireDepartments.filter((x) => x.id !== id)

  return (
    <Form
      form={form}
      onSubmit={({ n, desc, auto, pair }) => {
        if (refused) return alert.fail(refused)
        const body = {
          name: n,
          description: desc || null,
          is_auto_assigned: auto,
          ...(fixed ? {} : { qc_of_department_id: pair || null }),
        }
        const work = id ? writes.changeDept(id, fixed ? { name: n, description: body.description } : body) : writes.addDept(body)
        void work.then(({ error }) => {
          if (error) return alert.fail(error)
          onDone({ title: id ? 'Department saved' : 'Department added', rec: n })
        })
      }}
    >
      <FormAlert alert={alert} bottom={14} />
      {refused ? (
        <Banner tone="info" margin="0 0 14px">
          {refused}
        </Banner>
      ) : null}
      <Fields>
        <Field label="Name" wide name="n">
          <Input field id="d-n" placeholder="e.g. Municipal search" autoComplete="off" />
        </Field>
        <Field label="What it does" wide name="desc">
          <Input field id="d-d" placeholder="One line, shown on the departments list" autoComplete="off" />
        </Field>
        <Field
          label="How work reaches it"
          name="auto"
          hint={fixed ? `${d?.name ?? 'This'} is a working stage of the pipeline, so its place stays.` : 'Pipeline stages are assigned automatically. An exception branch is only used when an order needs it.'}
        >
          <Select
            field
            id="d-a"
            disabled={fixed}
            options={[
              ['1', 'Every order, in pipeline order'],
              ['0', 'On demand — an exception branch'],
            ]}
          />
        </Field>
        <Field label="Is it a QC of another stage?" name="pair" hint="A QC stage never goes to whoever did the stage it checks.">
          <Select
            field
            id="d-p"
            disabled={fixed}
            options={[['', 'No — it does its own work'] as const, ...others.map((x) => [x.id, `Yes — it checks ${stageName(x.name)}`] as const)]}
          />
        </Field>
      </Fields>
      {d ? (
        <Banner tone="info" margin="16px 0 0">
          <span className="text-small">
            <b>{d.people} people</b> belong to {stageName(d.name)}.
          </span>
        </Banner>
      ) : null}
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        {id && !fixed ? (
          <Btn variant="destructive" onClick={() => onRemove(id)}>
            Remove
          </Btn>
        ) : null}
        <Btn submit {...blockedBy(refused)} busy={pending}>
          {id ? 'Save changes' : 'Add department'}
        </Btn>
      </FormActions>
    </Form>
  )
}

export function useServerDeptRemoval() {
  const book = useStaffBook()
  const writes = useStaffWrites()
  const { confirm } = useStepUp()
  const stageName = useStageName()
  const ask = useConfirm()
  return (id: string, onDone: (spec: ToastSpec) => void) => {
    const d = book.wireDepartments.find((x) => x.id === id)
    if (!d) return
    const checkedBy = book.wireDepartments.filter((x) => x.qc_of_department_id === id)
    ask({
      intent: 'loss',
      title: `Remove ${stageName(d.name)}?`,
      body: `${d.people ? `${d.people} ${d.people === 1 ? 'person' : 'people'} would lose ${stageName(d.name)} from their departments.` : 'Nobody belongs to it.'}${
        checkedBy.length ? ` ${checkedBy.map((x) => stageName(x.name)).join(', ')} check${checkedBy.length === 1 ? 's' : ''} ${stageName(d.name)}. That pairing goes with it.` : ''
      }`,
      confirm: `Remove ${stageName(d.name)}`,
      cancel: 'Keep it',
      blocked: staffRefusal('manageDepartments', 'Removing a department') ?? undefined,
      onConfirm: async () => {
        let done = await writes.removeDept(id)
        if (done.code === 'auth.step_up_required') {
          if (!(await confirm('Removing a department takes it off everyone who belongs to it.', 'Remove the department'))) return
          done = await writes.removeDept(id)
        }
        if (done.error) throw new Refusal(done.error)
        onDone({ title: 'Department removed', rec: stageName(d.name) })
      },
    })
  }
}
