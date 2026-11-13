import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { Fault } from '@/shared/ui/Fault'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { capacityOptions } from '@/shared/ui/personOptions'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { blockedBy } from '@/shared/lib/buttonProps'
import { STAGE_LABEL, type WireAllPreview, type WireStageCode } from '@/domain/assignment/assignment.api'
import { useAssignmentOnServer, useAssignmentWrites, useAssignmentWritesPending, useServerCapacity } from '@/domain/assignment/useAssignmentServer'
import { useSession } from '@/domain/auth/SessionProvider'
import type { ServerOrder } from '@/data/types'

const planLines = (plan: WireAllPreview): [string, string][] => [
  ...plan.picks.map((p): [string, string] => [STAGE_LABEL[p.stage], `${p.name}, ${p.load} of ${p.target} today${p.over_target ? ', past their target' : ''}`]),
  ...plan.left.map((l): [string, string] => [STAGE_LABEL[l.stage], `Nobody. ${l.detail}`]),
]

export function ServerAssignmentTab({ srv, order, mayAssign }: { srv: ServerOrder; order: string; mayAssign: string | null }) {
  const onServer = useAssignmentOnServer()
  const manages = useSession().account?.capabilities.includes('assign.manage') ?? false
  const capacity = useServerCapacity()
  const writes = useAssignmentWrites()
  const pending = useAssignmentWritesPending()
  const { toast } = useUi()
  const ask = useConfirm()
  const [fault, refuse] = useRefusal()
  const people = capacity.data?.people ?? []
  const nameOf = (accountId: string | null) => people.find((p) => p.account_id === accountId)?.name ?? (accountId ? 'A teammate' : 'Nobody yet')
  const open = srv.stages.filter((s) => s.status !== 'finished' && !s.assignee)
  const locked = mayAssign ?? (!onServer ? 'Assigning work needs permission to see assignment.' : !manages ? 'Assigning work needs permission to manage assignment. Ask a company admin for access.' : capacity.isError ? 'The team could not be read from the server. Reload to try again.' : null)

  const place = async (stage: WireStageCode, held: string | null, staffId: string, confirm: string[] = [], reason?: string, strict = false): Promise<void> => {
    const body = { staff_member_id: staffId, ...(confirm.length ? { confirm, override_reason: reason ?? '' } : {}) }
    const out = held ? await writes.reassign(srv.uuid, stage, { ...body, expected_assignee_id: held }) : await writes.assign(srv.uuid, stage, body)
    const name = people.find((p) => p.staff_member_id === staffId)?.name ?? 'them'
    if (out.confirm.length && !confirm.length) {
      ask({
        intent: 'override',
        title: 'That assignment needs a reason',
        body: out.error ?? '',
        reason: { label: 'Why this person takes the stage', placeholder: 'For example: the order is due today and everyone else is full' },
        confirm: `Give it to ${name} anyway`,
        cancel: 'Pick someone else',
        onConfirm: (why) => place(stage, held, staffId, [...out.confirm], why, true),
      })
      return
    }
    if (out.error) {
      if (strict) throw new Refusal(out.error)
      refuse(out.error)
      return
    }
    refuse(null)
    toast({ title: `${STAGE_LABEL[stage]} given to ${name}`, rec: order })
  }

  const takeOff = async (stage: WireStageCode, name: string) => {
    const out = await writes.unassign(srv.uuid, stage)
    if (!refuse(out.error)) return
    toast({ title: `${name} taken off ${STAGE_LABEL[stage]}`, rec: order })
  }

  const runAll = async (confirm: string[] = [], reason?: string): Promise<void> => {
    const out = await writes.assignAll(srv.uuid, confirm.length ? { confirm, override_reason: reason ?? '' } : {})
    if (out.confirm.length && !confirm.length) {
      ask({
        intent: 'override',
        title: 'Assigning these goes past a rule',
        body: out.error ?? '',
        reason: { label: 'Why these people take the stages', placeholder: 'For example: the order is due today' },
        confirm: 'Assign anyway',
        cancel: 'Assign by hand instead',
        onConfirm: (why) => runAll([...out.confirm], why),
      })
      return
    }
    if (out.error) throw new Refusal(out.error)
    const n = out.value?.picks.length ?? 0
    toast({ title: `${n} stage${n === 1 ? '' : 's'} assigned`, rec: order })
  }

  const assignAll = async () => {
    const plan = await writes.previewAll(srv.uuid)
    if (plan.error || !plan.value) return void refuse(plan.error ?? 'The plan could not be read from the server.')
    refuse(null)
    const lines = planLines(plan.value)
    ask({
      intent: 'check',
      title: 'Assign the remaining stages',
      body: lines.length ? 'This is who the rules would pick.' : 'Every stage already has an owner.',
      facts: lines,
      confirm: 'Assign these',
      cancel: 'Cancel',
      blocked: plan.value.picks.length ? undefined : 'Nobody is free for any of these stages, so there is nothing to assign.',
      onConfirm: () => runAll(),
    })
  }

  return (
    <Card>
      <CardHead
        title={open.length ? `Stage owners · ${open.length} unassigned` : 'Stage owners'}
        actions={
          <Btn variant={open.length && !locked ? 'primary' : 'outline'} size="sm" busy={pending} {...blockedBy(locked, !open.length && 'Every stage already has an owner.')} onClick={() => void assignAll()}>
            Assign all
          </Btn>
        }
      />
      <div className="px-4 pt-3">
        <Fault text={fault} />
        {locked ? <Note bottom={8}>{locked}</Note> : null}
      </div>
      <List bare>
        {srv.stages.map((s) => {
          const code = s.stage as WireStageCode
          const done = s.status === 'finished'
          const current = people.find((p) => p.account_id === s.assignee)?.staff_member_id ?? ''
          return (
            <ListItem
              key={s.stage}
              title={s.name}
              detail={done ? `Finished by ${nameOf(s.finishedBy ?? s.assignee)}` : nameOf(s.assignee)}
              right={
                done || locked ? null : (
                  <span className="flex items-center gap-2">
                    <div className="min-w-48 max-w-72">
                      <PersonPicker
                        label={`Assign ${s.name}`}
                        stage={code}
                        options={capacityOptions(people, code)}
                        value={current}
                        placeholder="Choose someone"
                        onChange={(v) => v && v !== current && void place(code, s.assignee, v)}
                      />
                    </div>
                    {s.assignee ? (
                      <Btn variant="outline" size="sm" aria-label={`Take ${nameOf(s.assignee)} off ${s.name}`} onClick={() => void takeOff(code, nameOf(s.assignee))}>
                        Take off
                      </Btn>
                    ) : null}
                  </span>
                )
              }
            />
          )
        })}
      </List>
    </Card>
  )
}
