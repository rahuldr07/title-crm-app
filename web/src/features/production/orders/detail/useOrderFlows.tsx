import { useStageName } from '@/domain/company/naming'
import { useRules } from '@/domain/assignment/RulesProvider'
import { useSession } from '@/domain/auth/SessionProvider'
import { wouldSelfReview } from '@/domain/assignment/narrow'
import type { Assignments } from '@/data/types'
import { assignedToast } from '@/domain/orders/assignToast'
import { addCost, setAssignee, setAssignments, targetBreach, targetBreaches, undoAssignment } from '@/domain/orders/orderWrites'
import { type EditedOrder, type workingOn } from '@/domain/orders/orders'
import { whoName } from '@/domain/people/roster'
import { money, r2 } from '@/shared/lib/format'
import { Refusal } from '@/shared/lib/refusal'
import { Btn } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { AssignAllPreview, SelfReviewNote } from './AssignAllPreview'
import { CostForm } from './CostForm'
import { costTotalOf, planAssignAll } from './orderDetail'

type Working = ReturnType<typeof workingOn>

interface Flow {
  o: EditedOrder
  w: Working
  refuse: (refused: string | null) => boolean
}

export function useOrderFlows({ o, w, refuse }: Flow) {
  const { me, can } = useSession()
  const { toast, openModal, closeModal } = useUi()
  const ask = useConfirm()
  const { rules } = useRules()
  const stageName = useStageName()
  const assign: Assignments = o.a

  const setStage = (stage: string, value: string) => {
    if (!value) return
    if (value === '__clear') {
      if (refuse(setAssignee(me, o.id, stage, null))) toast({ title: `${stageName(stage)} unassigned`, rec: o.id })
      return
    }
    const paired = wouldSelfReview(assign, stage, value)
    if (paired) {
      openModal({
        title: 'That would be self-review',
        body: <SelfReviewNote who={value} paired={paired} stage={stage} />,
        footer: <Btn onClick={closeModal}>Pick someone else</Btn>,
      })
      return
    }
    const give = (overTarget: boolean, reason?: string) => {
      const before = assign[stage] ?? null
      const refused = setAssignee(me, o.id, stage, value, reason ? { overTarget, reason } : { overTarget })
      if (!refused) {
        toast(assignedToast(`${stageName(stage)} given to ${whoName(value)}`, o.id, before ? `${whoName(before)} had it before.` : 'Nobody had it before.', () => void refuse(undoAssignment(me, o.id, stage, value, before))))
      }
      return refused
    }
    const over = targetBreach(o.id, stage, value)
    if (!over) return void refuse(give(false))
    ask({
      intent: 'override',
      title: `${whoName(value)} is at their target`,
      body: over,
      reason: { label: `Why ${whoName(value)} takes this ${stageName(stage)}`, placeholder: 'For example: only they have worked this county this week' },
      confirm: `Give it to ${whoName(value)}`,
      cancel: 'Pick someone else',
      onConfirm: (why) => {
        const refused = give(true, why)
        if (refused) throw new Refusal(refused)
      },
    })
  }

  const assignAll = () => {
    const p = planAssignAll(o, assign, rules)
    if (!p.open.length) return toast({ title: 'Every stage already has an owner', rec: o.id, tone: 'info' })
    const n = p.preview.filter((x) => x.person).length
    const over = targetBreaches(o.id, p.taken)
    ask({
      intent: over.length ? 'override' : 'check',
      title: over.length ? 'Assign the remaining stages, past the daily target' : 'Assign the remaining stages',
      body: <AssignAllPreview orderId={o.id} plan={p} over={over} />,
      ...(over.length
        ? {
            reason: { label: 'Why these people go past their daily target', placeholder: 'For example: the order is due today and nobody else covers this county' },
          }
        : {}),
      confirm: over.length ? 'Assign past the target' : 'Assign these',
      cancel: over.length ? 'Assign by hand instead' : 'Cancel',
      blocked: n ? undefined : 'Nobody is eligible for any of these stages, so there is nothing to assign.',
      onConfirm: (why) => {
        const refused = setAssignments(me, o.id, p.taken, over.length ? { overTarget: true, ...(why ? { reason: why } : {}) } : {})
        if (refused) throw new Refusal(refused)
        toast({ title: `${n} stage${n === 1 ? '' : 's'} assigned`, rec: o.id })
      },
    })
  }

  const openCost = () =>
    openModal({
      title: 'Add a pass-through cost',
      body: (
        <CostForm
          onCancel={closeModal}
          onSubmit={(what, amt) => {
            const refused = addCost(me, o.id, what, amt)
            if (refused) return refused
            closeModal()
            toast(
              can('pricing')
                ? { title: `${money(amt)} added`, rec: o.id, text: `${money(r2(costTotalOf(w.costs) + amt))} in pass-through costs on this order` }
                : { title: 'Cost added', rec: o.id },
            )
            return null
          }}
        />
      ),
    })

  return { setStage, assignAll, openCost }
}
