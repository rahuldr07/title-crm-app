import { Refusal } from '@/shared/lib/refusal'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { List, ListItem } from '@/shared/ui/List'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { isDuplicateName } from '@/shared/lib/forms'
import { removePerm, savePerm, usePerms, useRoles } from '@/domain/auth/roles'
import { useSession } from '@/domain/auth/SessionProvider'
import { rewordRefusal } from '@/domain/auth/permissions'
import { Note } from '@/shared/ui/Layout'
import { useConfirm } from '@/shared/ui/Confirm'
import { permSchema } from './permSchema'
import { blockedBy } from '@/shared/lib/buttonProps'

export type PermView = { at: 'list' } | { at: 'edit'; k?: string }

export function PermsManager({
  view,
  onView,
  onClose,
  onDone,
}: {
  view: PermView
  onView: (v: PermView) => void
  onClose: () => void
  onDone: (spec: ToastSpec) => void
}) {
  const { me } = useSession()
  const perms = usePerms()
  const roles = useRoles()
  const usage = (k: string) => roles.filter((r) => r.p.includes(k)).map((r) => r.n)

  if (view.at === 'edit') {
    return <EditPerm k={view.k} onView={onView} onDone={onDone} />
  }

  return (
    <>
      <Note bottom={14}>
        The built-in ones are wired to real behaviour — turning one off actually stops the thing
        happening. You can reword a built-in one you hold yourself, and any of your own, and add
        your own on top. Your own are descriptive: nothing in the product checks them.
      </Note>
      <List>
        {perms.map((p) => {
          const held = usage(p.k)
          const locked = rewordRefusal(me, p.k)
          return (
            <ListItem
              key={p.k}
              title={
                <>
                  {p.n} {p.sys ? <Chip kind="n">Built in</Chip> : <Chip kind="b">Yours</Chip>}{' '}
                  {p.never ? <Chip kind="d">Never granted</Chip> : null}
                </>
              }
              detail={held.length ? `Held by ${held.join(', ')}` : 'Held by nobody'}
              right={
                <div className="grid max-w-56 justify-items-end gap-1">
                  <Btn variant="outline" size="sm" {...blockedBy(locked)} onClick={() => onView({ at: 'edit', k: p.k })}>
                    Edit
                  </Btn>
                </div>
              }
            />
          )
        })}
      </List>
      <FormActions>
        <Btn variant="outline" onClick={onClose}>
          Close
        </Btn>
        <Btn onClick={() => onView({ at: 'edit' })}>＋ Add a permission</Btn>
      </FormActions>
    </>
  )
}

function EditPerm({
  k,
  onView,
  onDone,
}: {
  k?: string | undefined
  onView: (v: PermView) => void
  onDone: (spec: ToastSpec) => void
}) {
  const { me } = useSession()
  const ask = useConfirm()
  const perms = usePerms()
  const roles = useRoles()
  const p = perms.find((x) => x.k === k)
  const form = useZodForm(
    permSchema((w) => isDuplicateName(perms, w, (x) => x.n, (x) => x.k === k)),
    { n: p?.n ?? '' },
  )
  const alert = useFormAlert()
  const held = k ? roles.filter((r) => r.p.includes(k)).map((r) => r.n) : []

  return (
    <Form
      form={form}
      onSubmit={({ n }) => {
        const refused = savePerm(me, n, k)
        if (refused) return alert.fail(refused)
        onView({ at: 'list' })
        onDone({ title: k ? 'Permission saved' : 'Permission added', rec: n })
      }}
    >
      <FormAlert alert={alert} bottom={14} />

      <Fields>
        <Field
          label="Wording"
          wide
          name="n"
          hint={
            p?.sys
              ? 'Renaming changes how it reads everywhere. What it controls stays the same.'
              : 'Shown on the roles matrix and in the role editor.'
          }
        >
          <Input field id="pm-n" placeholder="e.g. Approve a rush order" autoComplete="off" />
        </Field>
      </Fields>

      {p?.never ? (
        <Banner
          tone="warning"
         
          title={<span className="text-small">This one can never be granted</span>}
          margin="16px 0 0"
        >
          <span className="text-small">
            It sits on the matrix so its absence is visible rather than merely missing.
          </span>
        </Banner>
      ) : p?.sys ? (
        <Banner
          tone="info"
         
          title={<span className="text-small">Built in</span>}
          margin="16px 0 0"
        >
          <span className="text-small">
            Wired to real behaviour, so it can be renamed but not deleted.{' '}
            {held.length ? `Held by ${held.join(', ')}.` : 'Held by nobody.'}
          </span>
        </Banner>
      ) : (
        <Banner
          tone="info"
         
          title={<span className="text-small">Your own permission</span>}
          margin="16px 0 0"
        >
          <span className="text-small">
            A permission you add is a label you can tick against roles. It records intent — it will
            not gate anything until that behaviour is built.
          </span>
        </Banner>
      )}

      <FormActions>
        <Btn variant="outline" onClick={() => onView({ at: 'list' })}>
          Back
        </Btn>
        {k && !p?.sys ? (
          <Btn
            variant="destructive"
            onClick={() =>
              ask({
                intent: 'loss',
                title: `Remove “${p?.n ?? ''}”?`,
                body: held.length ? `It is ticked on ${held.join(', ')} and will come off ${held.length === 1 ? 'that role' : 'those roles'}.` : 'No role has it ticked.',
                confirm: 'Remove the permission',
                cancel: 'Keep it',
                onConfirm: () => {
                  const refused = removePerm(me, k)
                  if (refused) throw new Refusal(refused)
                  onView({ at: 'list' })
                  onDone({ title: 'Permission removed', rec: p?.n ?? '' })
                },
              })
            }
          >
            Remove
          </Btn>
        ) : null}
        <Btn submit>{k ? 'Save' : 'Add permission'}</Btn>
      </FormActions>
    </Form>
  )
}
