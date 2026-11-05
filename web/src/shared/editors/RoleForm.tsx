import { Refusal } from '@/shared/lib/refusal'
import { useController } from 'react-hook-form'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input, Switch } from '@/shared/ui/Controls'
import { List, ListItem } from '@/shared/ui/List'
import { Why } from '@/shared/ui/Why'
import { Label } from '@/shared/ui/Card'
import { isDuplicateName } from '@/shared/lib/forms'
import { ADMIN_FLOOR, removeRole, saveRole, usePerms, useRoles } from '@/domain/auth/roles'
import { useStaff } from '@/domain/people/roster'
import { useSession } from '@/domain/auth/SessionProvider'
import { mayGrant } from '@/domain/auth/permissions'
import { useConfirm } from '@/shared/ui/Confirm'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { roleSchema } from './roleSchema'

export function RoleForm({
  id,
  onCancel,
  onDone,
  onRemove,
  onManagePerms,
  isAdmin,
}: {
  id?: string | undefined
  onCancel: () => void
  onDone: (spec: ToastSpec, roleId: string) => void
  onRemove: (id: string) => void
  onManagePerms: () => void
  isAdmin: boolean
}) {
  const roles = useRoles()
  const perms = usePerms()
  const staff = useStaff()
  const { me } = useSession()

  const r = roles.find((x) => x.id === id)
  const form = useZodForm(
    roleSchema((name) => isDuplicateName(roles, name, (x) => x.n, (x) => x.id === id)),
    { n: r?.n ?? '', desc: r?.desc ?? '', p: r?.p ?? ['own'] },
  )
  const { field: picked, fieldState } = useController({ control: form.control, name: 'p' })
  const alert = useFormAlert()

  const held = id ? staff.filter((s) => s.r === id && s.active !== false).length : 0

  const toggle = (k: string, on: boolean) =>
    picked.onChange(on ? [...new Set([...picked.value, k])] : picked.value.filter((x) => x !== k))

  return (
    <Form
      form={form}
      onSubmit={({ n, desc, p }) => {
        const saved = saveRole(me, { n, desc, p, lock: r?.lock }, id)
        if (saved.id === null) return alert.fail(saved.refused)
        onDone({ title: id ? 'Role saved' : 'Role added', rec: n }, saved.id)
      }}
    >
      <FormAlert alert={alert} bottom={14} />

      <Fields>
        <Field label="Name" name="n" hint={r?.lock ? 'Call it whatever suits you. It cannot be deleted.' : undefined}>
          <Input field id="r-n" placeholder="e.g. Billing clerk" autoComplete="off" />
        </Field>
        <Field label="What it is for" name="desc">
          <Input field id="r-d" placeholder="One line" autoComplete="off" />
        </Field>
      </Fields>

      <div className="mt-4.5">
        <Label>What this role can do</Label>
      </div>
      <List>
        {perms.map((p) => {
          const on = picked.value.includes(p.k)
          const block = !!p.never
          const floor = id === 'admin' && ADMIN_FLOOR.includes(p.k)
          const withheld = !block && !floor && !mayGrant(me, p.k)
          const why = block
            ? 'Not available to any role, by design.'
            : floor
              ? 'The admin role keeps this. Someone has to be able to administer.'
              : withheld
                ? 'Your role does not hold this, so you cannot grant it or take it away. A company admin can.'
                : null
          const note = `perm-${p.k}-why`
          return (
            <ListItem
              key={p.k}
              title={p.n}
              detail={why || p.sys ? undefined : 'Your own permission'}
              right={
                <Switch
                  label={`${p.n} for ${r?.n ?? 'the new role'}`}
                  checked={on && !block}
                  disabled={!!why}
                  describedBy={why ? note : undefined}
                  onChange={(next) => toggle(p.k, next)}
                />
              }
              below={why ? <Why id={note}>{why}</Why> : undefined}
            />
          )
        })}
      </List>
      {fieldState.error ? (
        <div className="tf-error" role="alert">
          {fieldState.error.message}
        </div>
      ) : null}

      {isAdmin ? (
        <Btn variant="outline" size="sm" className="mt-3" onClick={onManagePerms}>
          Manage permissions
        </Btn>
      ) : null}

      {r?.lock ? (
        <Banner
          tone="info"
         
          title={<span className="text-13">This role cannot be deleted</span>}
          margin="16px 0 0"
        >
          <span className="text-13">
            Staff is the floor and Company admin the ceiling, and every workspace needs both. You can
            rename them and adjust what they can do, within reason.
          </span>
        </Banner>
      ) : null}

      {held ? (
        <Banner tone="warning" margin="16px 0 0">
          <span className="text-13">
            <b>
              {held} {held === 1 ? 'person holds' : 'people hold'} this role.
            </b>{' '}
            A change applies to all of them at once.
          </span>
        </Banner>
      ) : null}

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        {id && !r?.lock ? (
          <Btn variant="destructive" onClick={() => onRemove(id)}>
            Remove
          </Btn>
        ) : null}
        <Btn submit>{id ? 'Save role' : 'Add role'}</Btn>
      </FormActions>
    </Form>
  )
}

export function useRoleRemoval() {
  const roles = useRoles()
  const staff = useStaff()
  const { me } = useSession()
  const ask = useConfirm()
  return (id: string, onDone: (spec: ToastSpec) => void) => {
    const r = roles.find((x) => x.id === id)
    if (!r || r.lock) return
    const held = staff.filter((s) => s.r === id)
    ask({
      intent: 'loss',
      title: `Remove ${r.n}?`,
      body: held.length
        ? `${held.length} ${held.length === 1 ? 'person' : 'people'} (${held.map((s) => s.n).join(', ')}) will drop back to Staff.`
        : 'Nobody holds this role.',
      confirm: `Remove ${r.n}`,
      cancel: 'Keep the role',
      onConfirm: () => {
        const refused = removeRole(me, id)
        if (refused) throw new Refusal(refused)
        onDone({ title: 'Role removed', rec: r.n })
      },
    })
  }
}
