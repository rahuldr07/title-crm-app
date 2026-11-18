import { STAGE_LABEL, type WireAllPreview, type WireStageCode } from '@/domain/assignment/assignment.api'
import { useAssignmentOnServer, useAssignmentWrites, useServerCapacity } from '@/domain/assignment/useAssignmentServer'
import { useSession } from '@/domain/auth/SessionProvider'
import type { ServerOrder } from '@/data/types'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { Refusal } from '@/shared/lib/refusal'

const planLines = (plan: WireAllPreview): [string, string][] => [
  ...plan.picks.map((p): [string, string] => [STAGE_LABEL[p.stage], `${p.name}, ${p.load} of ${p.target} today${p.over_target ? ', past their target' : ''}`]),
  ...plan.left.map((l): [string, string] => [STAGE_LABEL[l.stage], `Nobody. ${l.detail}`]),
]

export function useServerAssign(srv: ServerOrder | undefined, order: string) {
  const onServer = useAssignmentOnServer()
  const manages = useSession().account?.capabilities.includes('assign.manage') ?? false
  const capacity = useServerCapacity()
  const writes = useAssignmentWrites()
  const { toast } = useUi()
  const ask = useConfirm()
  const people = capacity.data?.people ?? []
  const locked = !onServer
    ? 'Assigning work needs permission to see assignment.'
    : !manages
      ? 'Assigning work needs permission to manage assignment. Ask a company admin for access.'
      : capacity.isError
        ? 'The team could not be read from the server. Reload to try again.'
        : null

  const place = async (stage: WireStageCode, held: string | null, staffId: string, confirm: string[] = [], reason?: string, strict = false): Promise<string | null> => {
    if (!srv) return null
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
        onConfirm: async (why) => void (await place(stage, held, staffId, [...out.confirm], why, true)),
      })
      return null
    }
    if (out.error) {
      if (strict) throw new Refusal(out.error)
      return out.error
    }
    toast({ title: `${STAGE_LABEL[stage]} given to ${name}`, rec: order })
    return null
  }

  const runAll = async (confirm: string[] = [], reason?: string): Promise<void> => {
    if (!srv) return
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

  const assignAll = async (): Promise<string | null> => {
    if (!srv) return null
    const plan = await writes.previewAll(srv.uuid)
    if (plan.error || !plan.value) return plan.error ?? 'The plan could not be read from the server.'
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
    return null
  }

  return { people, locked, place, assignAll }
}
