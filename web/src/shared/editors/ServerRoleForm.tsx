import { Refusal } from '@/shared/lib/refusal'
import { z } from 'zod/mini'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { freshName, isDuplicateName } from '@/shared/lib/forms'
import { staffRefusal, useStaffBook } from '@/domain/people/staffBook'
import { useStaffWrites, useStaffWritesPending } from '@/domain/people/useStaffServer'
import { useConfirm } from '@/shared/ui/Confirm'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { useStepUp } from './StepUp'
import { blockedBy } from '@/shared/lib/buttonProps'

const schema = (taken: (name: string) => boolean) =>
  z.object({
    n: freshName('A name is required.', taken, (n) => `There is already a role called ${n}.`).check(z.maxLength(80, 'At most 80 characters.')),
    desc: z.string().check(z.trim(), z.maxLength(300, 'At most 300 characters.')),
  })

export function ServerRoleForm({ id, onCancel, onDone, onRemove }: { id?: string | undefined; onCancel: () => void; onDone: (spec: ToastSpec) => void; onRemove: (id: string) => void }) {
  const book = useStaffBook()
  const writes = useStaffWrites()
  const pending = useStaffWritesPending()
  const alert = useFormAlert()
  const r = book.wireRoles.find((x) => x.id === id)
  const form = useZodForm(schema((name) => isDuplicateName(book.wireRoles, name, (x) => x.name, (x) => x.id === id)), { n: r?.name ?? '', desc: r?.description ?? '' })
  const refused = staffRefusal('manageRoles', id ? 'Saving this role' : 'Adding a role')

  return (
    <Form
      form={form}
      onSubmit={({ n, desc }) => {
        if (refused) return alert.fail(refused)
        const body = { name: n, description: desc || null }
        void (id ? writes.changeRole(id, body) : writes.addRole(body)).then(({ error }) => {
          if (error) return alert.fail(error)
          onDone({ title: id ? 'Role saved' : 'Role added', rec: n })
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
        <Field label="Name" name="n">
          <Input field id="r-n" placeholder="e.g. Billing clerk" autoComplete="off" />
        </Field>
        <Field label="What it is for" name="desc">
          <Input field id="r-d" placeholder="One line" autoComplete="off" />
        </Field>
      </Fields>
      <Note top={12}>
        {r ? `${r.name} holds ${r.capabilities.length} permissions and ${r.members} ${r.members === 1 ? 'person' : 'people'}. ` : ''}
        What a role can do is changed through a reviewed permission change, not from this form.
      </Note>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        {id && !r?.built_in ? (
          <Btn variant="destructive" onClick={() => onRemove(id)}>
            Remove
          </Btn>
        ) : null}
        <Btn submit {...blockedBy(refused)} busy={pending}>
          {id ? 'Save role' : 'Add role'}
        </Btn>
      </FormActions>
    </Form>
  )
}

export function useServerRoleRemoval() {
  const book = useStaffBook()
  const writes = useStaffWrites()
  const { confirm } = useStepUp()
  const ask = useConfirm()
  return (id: string, onDone: (spec: ToastSpec) => void) => {
    const r = book.wireRoles.find((x) => x.id === id)
    if (!r || r.built_in) return
    ask({
      intent: 'loss',
      title: `Remove ${r.name}?`,
      body: r.members ? `${r.members} ${r.members === 1 ? 'person holds' : 'people hold'} ${r.name}. They move to the default role.` : 'Nobody holds it.',
      confirm: `Remove ${r.name}`,
      cancel: 'Keep the role',
      blocked: staffRefusal('manageRoles', 'Removing a role') ?? undefined,
      onConfirm: async () => {
        let done = await writes.removeRole(id)
        if (done.code === 'auth.step_up_required') {
          if (!(await confirm('Removing a role moves everyone who holds it to the default role.', 'Remove the role'))) return
          done = await writes.removeRole(id)
        }
        if (done.error) throw new Refusal(done.error)
        onDone({ title: 'Role removed', rec: r.name })
      },
    })
  }
}
