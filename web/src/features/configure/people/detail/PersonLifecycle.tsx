import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Select, Textarea } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Banner } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useRoles } from '@/domain/auth/roles'
import { useStepUp } from '@/shared/editors/StepUp'
import { staffRefusal, useStaffBook } from '@/domain/people/staffBook'
import { useStaffWrites, useStaffWritesPending } from '@/domain/people/useStaffServer'
import { leaveProblem, movesFor, lifecycleOf } from '@/domain/people/lifecycle'
import { statusText, usDay } from '@/domain/people/staff.map'
import { fmtUsDate, iso, TZ2, isDate } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { blockedBy } from '@/shared/lib/buttonProps'
import type { RowAction } from '@/shared/ui/RowActions'
import { useSession } from '@/domain/auth/SessionProvider'
import { staffRefusal as seedRefusal } from '@/domain/auth/permissions'
import { saveStaff } from '@/domain/people/roster'

function ReasonModal({ title, verb, onCancel, onSubmit }: { title: string; verb: string; onCancel: () => void; onSubmit: (reason: string, day: string) => Promise<string | null> }) {
  const [reason, setReason] = useState('')
  const [day, setDay] = useState<Date | null>(null)
  const [fault, setFault] = useState<string | null>(null)
  const dated = title.startsWith('Record')
  const go = () => {
    if (!reason.trim()) return setFault('A reason is required, so the record explains itself later.')
    if (dated && !isDate(day)) return setFault('Choose the last working day.')
    void onSubmit(reason.trim(), day && isDate(day) ? iso(day) : '').then((failed) => failed && setFault(failed))
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        go()
      }}
    >
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Fields>
        {dated ? (
          <Field label="Last working day" wide>
            <DatePicker label="Last working day" zone={TZ2} value={day} onChange={setDay} />
          </Field>
        ) : null}
        <Field label="Reason" wide>
          <Textarea field label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>{verb}</Btn>
      </FormActions>
    </form>
  )
}

export function PersonLifecycle({ person }: { person: Person }) {
  const roles = useRoles()
  const writes = useStaffWrites()
  const pending = useStaffWritesPending()
  const { confirm } = useStepUp()
  const { openModal, closeModal, toast } = useUi()
  const [role, setRole] = useState(person.srv?.roleId ?? roles.find((r) => r.lock && r.p.length < 5)?.id ?? roles[0]?.id ?? '')
  const moves = movesFor(person)
  const manage = staffRefusal('manageStaff', 'Changing this record')
  const invite = staffRefusal('invite', 'Inviting someone to sign in') ?? manage
  const status = lifecycleOf(person)

  const [fault, refuse] = useRefusal()
  const report = (failed: string | null, done: ToastSpec) => {
    refuse(failed)
    if (!failed) toast(done)
    return failed
  }

  const runGuarded = async <T extends { error: string | null; code?: string }>(why: string, action: string, work: () => Promise<T>): Promise<T> => {
    const first = await work()
    if (first.code !== 'auth.step_up_required') return first
    const confirmed = await confirm(why, action)
    return confirmed ? work() : first
  }

  return (
    <Card padded top={16}>
      <Label>Employment</Label>
      <Fault text={fault} />
      <List>
        <ListItem
          icon={<span className={status === 'active' ? 'text-success-text' : status === 'on_notice' ? 'text-warning-text' : 'text-danger-text'}>{status === 'active' ? '✓' : '⚑'}</span>}
          title={statusText(person)}
          detail={
            status === 'left'
              ? `Left ${fmtUsDate(usDay(person.srv?.left ?? null))}${person.srv?.leftReason ? ` — ${person.srv.leftReason}` : ''}. Their sign-in is off and their history is kept.`
              : status === 'on_notice'
                ? 'Still working, and will leave. Record the last day when it comes.'
                : 'Counted in capacity and eligible for assignment.'
          }
          right={
            moves.reactivate ? (
              <Btn
                variant="outline"
                size="sm"
                {...blockedBy(manage)}
                busy={pending}
                onClick={() => void writes.reactivate(person.id).then(({ error }) => report(error, { title: 'Back to active', rec: person.n }))}
              >
                {status === 'left' ? 'Re-enable' : 'Back to active'}
              </Btn>
            ) : undefined
          }
        />
        {person.srv?.accountId ? (
          <ListItem icon={<span className="text-success-text">✓</span>} title="Can sign in" detail={`Account ${person.srv.accountStatus ?? 'active'}.`} right={undefined} />
        ) : (
          <ListItem
            icon={<span>·</span>}
            title="No sign-in yet"
            detail={person.e ? `An invitation goes to ${person.e}.` : 'Add a work email, then invite them.'}
            right={undefined}
          />
        )}
      </List>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        {moves.invite || moves.role ? (
          <div className="min-w-48">
            <Select<string> label="Role" value={role} onChange={setRole} options={roles.map((r) => [r.id, r.n] as const)} />
          </div>
        ) : null}
        {moves.invite ? (
          <Btn
            variant="outline"
            {...blockedBy(invite, !person.e && 'Add a work email first.')}
            busy={pending}
            onClick={() =>
              void runGuarded('Inviting someone into a role with more than the basic access', 'Send the invite', () => writes.invite(person.id, role || null)).then((r) =>
                report(r.error, { title: 'Invitation sent', rec: person.e }),
              )
            }
          >
            Invite to sign in
          </Btn>
        ) : null}
        {moves.role ? (
          <Btn
            variant="outline"
            {...blockedBy(manage, role === person.srv?.roleId && 'This is already their role.')}
            busy={pending}
            onClick={() => void runGuarded('Changing someone’s role', 'Change the role', () => writes.setRole(person.id, role)).then((r) => report(r.error, { title: 'Role changed', rec: person.n }))}
          >
            Change role
          </Btn>
        ) : null}
        {moves.notice ? (
          <Btn
            variant="outline"
            {...blockedBy(manage)}
            busy={pending}
            onClick={() =>
              openModal({
                title: `Put ${person.n} on notice`,
                body: (
                  <ReasonModal
                    title="Put on notice"
                    verb="Put on notice"
                    onCancel={closeModal}
                    onSubmit={async (reason) => {
                      const { error: failed } = await writes.notice(person.id, reason)
                      if (!failed) {
                        closeModal()
                        toast({ title: 'Put on notice', rec: person.n })
                      }
                      return failed
                    }}
                  />
                ),
              })
            }
          >
            Put on notice
          </Btn>
        ) : null}
        {moves.leave ? (
          <Btn
            variant="destructive"
            {...blockedBy(manage)}
            busy={pending}
            onClick={() =>
              openModal({
                title: `Record ${person.n} leaving`,
                body: (
                  <ReasonModal
                    title="Record leaving"
                    verb="Record leaving"
                    onCancel={closeModal}
                    onSubmit={async (reason, day) => {
                      const problem = leaveProblem(day, person.srv?.joined ?? '')
                      if (problem) return problem
                      const { error: failed } = await writes.leave(person.id, day, reason)
                      if (!failed) {
                        closeModal()
                        toast({ title: 'Leaving recorded', rec: person.n })
                      }
                      return failed
                    }}
                  />
                ),
              })
            }
          >
            Record leaving
          </Btn>
        ) : null}
      </div>
      <Note top={12}>
        Leaving turns the sign-in off, takes them out of every department and marks their open stages, future leave and loans for clean-up. Their ratings and hours stay in every report.
      </Note>
    </Card>
  )
}


export function usePersonMoves(person: Person | undefined, refuse: (refused: string | null) => boolean): RowAction[] {
  const { me } = useSession()
  const server = useStaffBook().server
  const writes = useStaffWrites()
  const pending = useStaffWritesPending()
  const { openModal, closeModal, toast } = useUi()
  if (!person) return []
  if (!server) {
    const refused = seedRefusal(me)
    const set = (active: boolean) => {
      if (refuse(saveStaff(me, { ...person, active }, person.id).refused)) toast({ title: active ? 'Enabled' : 'Disabled', rec: person.n })
    }
    return [person.active === false ? { label: 'Enable', refused, onSelect: () => set(true) } : { label: 'Disable', refused, danger: true, onSelect: () => set(false) }]
  }
  const moves = movesFor(person)
  const refused = staffRefusal('manageStaff', 'Changing this record') ?? (pending ? 'Another change is still saving.' : null)
  return [
    ...(moves.reactivate ? [{ label: 'Enable', refused, onSelect: () => void writes.reactivate(person.id).then(({ error }) => refuse(error) && toast({ title: 'Back to active', rec: person.n })) }] : []),
    ...(moves.leave
      ? [
          {
            label: 'Record leaving',
            refused,
            danger: true,
            onSelect: () =>
              openModal({
                title: `Record ${person.n} leaving`,
                body: (
                  <ReasonModal
                    title="Record leaving"
                    verb="Record leaving"
                    onCancel={closeModal}
                    onSubmit={async (reason, day) => {
                      const problem = leaveProblem(day, person.srv?.joined ?? '')
                      if (problem) return problem
                      const { error: failed } = await writes.leave(person.id, day, reason)
                      if (!failed) {
                        closeModal()
                        toast({ title: 'Leaving recorded', rec: person.n })
                      }
                      return failed
                    }}
                  />
                ),
              }),
          },
        ]
      : []),
  ]
}
