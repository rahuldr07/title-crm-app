import { Refusal } from '@/shared/lib/refusal'
import { useStageName } from '@/domain/company/naming'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input, Select } from '@/shared/ui/Controls'
import { useLiveWork } from '@/domain/orders/liveWork'
import { isDuplicateName } from '@/shared/lib/forms'
import { removeDept, saveDept, useDepartments } from '@/domain/company/departments'
import { useStaff } from '@/domain/people/roster'
import { useSession } from '@/domain/auth/SessionProvider'
import { deptSchema } from './deptSchema'
import type { ToastSpec } from '@/shared/lib/toastSpec'

export function DeptForm({
  id,
  onCancel,
  onDone,
  onRemove,
}: {
  id?: string | undefined
  onCancel: () => void
  onDone: (spec: ToastSpec) => void
  onRemove: (id: string) => void
}) {
  const depts = useDepartments()
  const staff = useStaff()
  const { me } = useSession()
  const { dwork } = useLiveWork()
  const stageName = useStageName()

  const d = depts.find((x) => x.id === id)
  const form = useZodForm(
    deptSchema((name) => isDuplicateName(depts, name, (x) => stageName(x.n), (x) => x.id === id)),
    { n: d ? stageName(d.n) : '', desc: d?.desc ?? '', auto: d?.auto === false || !d ? '0' : '1', pair: d?.pair ?? '' },
  )
  const alert = useFormAlert()

  const others = depts.filter((x) => x.id !== id && !x.pair)

  const people = d ? staff.filter((s) => s.dep.includes(d.n) && s.active !== false).length : 0
  const load = d ? (dwork[d.n]?.tot ?? 0) : 0

  return (
    <Form
      form={form}
      onSubmit={({ n, desc, auto, pair }) => {
        const refused = saveDept(me, { n, desc, auto, pair: pair || null, qc: !!pair }, id)
        if (refused) return alert.fail(refused)
        onDone({ title: id ? 'Department saved' : 'Department added', rec: n })
      }}
    >
      <FormAlert alert={alert} bottom={14} />

      <Fields>
        <Field label="Name" wide name="n" hint={d ? 'The same name as the stage under Workflow › Naming: change it in either place and both read the new one.' : undefined}>
          <Input field id="d-n" placeholder="e.g. Municipal search" autoComplete="off" />
        </Field>
        <Field label="What it does" wide name="desc">
          <Input field id="d-d" placeholder="One line, shown on the departments list" autoComplete="off" />
        </Field>
        <Field
          label="How work reaches it"
          name="auto"
          hint="Pipeline stages are assigned automatically. An exception branch is only used when an order needs it."
        >
          <Select
            field
            id="d-a"
            disabled
            why={d ? 'A stage keeps its place: the placement engine runs the built-in pipeline.' : 'A new department joins as an on-demand branch: the placement engine runs the built-in pipeline.'}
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
            disabled
            why="Which stage checks which is fixed by the built-in pipeline."
            options={[
              ['', 'No — it does its own work'] as const,
              ...others.map((x) => [x.n, `Yes — it checks ${stageName(x.n)}`] as const),
            ]}
          />
        </Field>
      </Fields>

      {d ? (
        <Banner tone="info" margin="16px 0 0">
          <span className="text-13">
            <b>{people} people</b> belong to {stageName(d.n)}
            {load ? `, carrying ${load} stage tasks today` : ''}.
          </span>
        </Banner>
      ) : (
        <Banner
          tone="warning"
         
          title={<span className="text-13">A new department starts with nobody in it</span>}
          margin="16px 0 0"
        >
          <span className="text-13">
            It joins as an on-demand branch: add people to it from their staff record, and it shows on
            the departments list with them. Orders are not placed on it automatically.
          </span>
        </Banner>
      )}

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        {id ? (
          <Btn variant="destructive" onClick={() => onRemove(id)}>
            Remove
          </Btn>
        ) : null}
        <Btn submit>{id ? 'Save changes' : 'Add department'}</Btn>
      </FormActions>
    </Form>
  )
}

export function useDeptRemoval() {
  const depts = useDepartments()
  const staff = useStaff()
  const { me } = useSession()
  const { dwork } = useLiveWork()
  const stageName = useStageName()
  const ask = useConfirm()
  return (id: string, onDone: (spec: ToastSpec) => void) => {
    const d = depts.find((x) => x.id === id)
    if (!d) return
    const people = staff.filter((s) => s.dep.includes(d.n))
    const work = dwork[d.n]?.tot ?? 0
    const checkedBy = depts.filter((x) => x.pair === d.n).map((x) => x.n)
    ask({
      intent: 'loss',
      title: `Remove ${stageName(d.n)}?`,
      body: `${people.length ? `${people.length} ${people.length === 1 ? 'person' : 'people'} would lose ${stageName(d.n)} from their departments.` : 'Nobody belongs to it.'}${work ? ` It is carrying ${work} stage tasks today.` : ''}${
        checkedBy.length ? ` ${checkedBy.map(stageName).join(', ')} check${checkedBy.length === 1 ? 's' : ''} ${stageName(d.n)}. That pairing goes with it, and the self-review rule stops applying to those stages.` : ''
      }`,
      confirm: `Remove ${stageName(d.n)}`,
      cancel: 'Keep it',
      onConfirm: () => {
        const refused = removeDept(me, id)
        if (refused) throw new Refusal(refused)
        onDone({ title: 'Department removed', rec: stageName(d.n) })
      },
    })
  }
}
