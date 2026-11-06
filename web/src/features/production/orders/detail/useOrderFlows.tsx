import { useStageName } from '@/domain/company/naming'
import { useRules } from '@/domain/assignment/RulesProvider'
import { useSession } from '@/domain/auth/SessionProvider'
import { wouldSelfReview } from '@/domain/assignment/narrow'
import { DOC_REQ, curIdx, curStageOf, isHeld } from '@/domain/assignment/sla'
import { ASSIGN_STAGES } from '@/data/org'
import type { Assignments, OrderStatus } from '@/data/types'
import { statusRefusal } from '@/domain/orders/statusMoves'
import { assignedToast } from '@/domain/orders/assignToast'
import { addCost, addNote, finishStage, setAssignee, setAssignments, setOrderField, targetBreach, targetBreaches, undoAssignment } from '@/domain/orders/orderWrites'
import { markRated, ratedForSending } from '@/domain/orders/ratings'
import { type EditedOrder, type OrderEdits, type StageRating, type workingOn } from '@/domain/orders/orders'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { whoName } from '@/domain/people/roster'
import { money, r2 } from '@/shared/lib/format'
import { Refusal } from '@/shared/lib/refusal'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { AssignAllPreview, SelfReviewNote } from './AssignAllPreview'
import { CostForm } from './CostForm'
import { DefectForm } from './DefectForm'
import { costTotalOf, planAssignAll } from './orderDetail'
import { movedToast } from './orderToasts'
import { holdNote } from './holdNote'

type Working = ReturnType<typeof workingOn>

interface Flow {
  o: EditedOrder
  w: Working
  refuse: (refused: string | null) => boolean
  onDefectLogged: () => void
  onAssignTab: () => void
}

export function useOrderFlows({ o, w, refuse, onDefectLogged, onAssignTab }: Flow) {
  const { me, can } = useSession()
  const { toast, openModal, closeModal, closeAll } = useUi()
  const ask = useConfirm()
  const { rules } = useRules()
  const statuses = useStatuses()
  const stageName = useStageName()
  const assign: Assignments = o.a

  const undoMove = (before: OrderStatus): (() => void) | null =>
    statusRefusal(me, o.id, before) === null ? () => void refuse(setOrderField(me, o.id, 'stt', before)) : null

  const field = <K extends keyof OrderEdits>(key: K, value: OrderEdits[K]) => {
    if (o.srv) return
    if (key === 'stt' && (isHeld(value as OrderStatus) || value === 'canc')) return holdOrCancel(value as OrderStatus)
    if (refuse(setOrderField(me, o.id, key, value)) && key === 'stt') {
      toast(movedToast(statusName(String(value), statuses), o.id, undoMove(o.stt)))
    }
  }

  const holdOrCancel = (to: OrderStatus) => {
    const name = statusName(to, statuses)
    const stage = curStageOf(o)
    const cancel = to === 'canc'
    const refused = statusRefusal(me, o.id, to)
    if (refused) return void refuse(refused)
    ask({
      intent: cancel ? 'loss' : 'check',
      title: cancel ? `Cancel ${o.id}?` : `Move ${o.id} to ${name}?`,
      body: cancel ? (
        'A cancelled order leaves every queue and is not delivered or billed.'
      ) : (
        <>
          {holdNote(o, to, stage ? stageName(stage) : 'the stage it left')}
          {to === 'docreq' && !o.a[DOC_REQ] && can('assign') ? (
            <>
              {' '}
              <LinkButton
                onClick={() => {
                  closeAll()
                  onAssignTab()
                }}
              >
                Assign {stageName(DOC_REQ)} first
              </LinkButton>
            </>
          ) : null}
        </>
      ),
      reason: { label: cancel ? 'Why it is cancelled' : `Why it goes to ${name}`, placeholder: cancel ? 'For example: the client withdrew the order' : 'For example: waiting on the vesting deed from the client' },
      confirm: cancel ? `Cancel ${o.id}` : `Move to ${name}`,
      cancel: cancel ? 'Keep the order' : 'Not yet',
      onConfirm: (why) => {
        const r = setOrderField(me, o.id, 'stt', to, why)
        if (r) throw new Refusal(r)
        toast(movedToast(name, o.id, undoMove(o.stt)))
      },
    })
  }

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

  const openDefect = () =>
    openModal({
      title: 'Log a defect',
      body: (
        <DefectForm
          onCancel={closeModal}
          onSubmit={(criterion, text) => {
            const refused = addNote(me, o.id, `Defect · ${criterion} — ${text}`, true)
            if (refused) return refused
            closeModal()
            toast({ title: 'Defect logged', rec: o.id, text: 'Against the order and the field.' })
            onDefectLogged()
            return null
          }}
        />
      ),
    })

  const finish = (stageNow: string) => {
    const before = o.stt
    const next = stageNow === DOC_REQ ? curStageOf(o) : ASSIGN_STAGES[curIdx(o) + 1]
    const owner = next ? o.a[next] : null
    ask({
      intent: 'check',
      title: `Finish ${stageName(stageNow)} on ${o.id}?`,
      body: !next ? (
        'This is the last stage, so the order is sent to the client.'
      ) : stageNow === DOC_REQ ? (
        `The order goes back to ${stageName(next)}${owner ? `, ${whoName(owner)}` : ''}.`
      ) : owner ? (
        `The order moves on to ${stageName(next)}.`
      ) : (
        <>
          The order moves on to {stageName(next)}, which nobody holds yet, so it will wait in Exceptions until someone is assigned.
          {can('assign') ? (
            <>
              {' '}
              <LinkButton
                onClick={() => {
                  closeAll()
                  onAssignTab()
                }}
              >
                Assign {stageName(next)} first
              </LinkButton>
            </>
          ) : null}
        </>
      ),
      facts: [['Hands to', next ? `${stageName(next)}: ${owner ? whoName(owner) : 'nobody yet'}` : 'The client (Sent)']],
      confirm: `Finish ${stageName(stageNow)}`,
      cancel: 'Not yet',
      onConfirm: () => {
        const r = finishStage(me, o.id)
        if (!r.done) throw new Refusal(r.why)
        const undo = undoMove(before)
        toast({
          title: `${stageName(r.from)} finished`,
          rec: o.id,
          text: r.to === 'Sent' ? 'Sent to the client.' : r.from === DOC_REQ ? `Back to ${stageName(r.to)}.` : `Handed to ${stageName(r.to)}.`,
          ...(undo ? { action: { label: 'Undo', undo: true, on: undo } } : {}),
        })
      },
    })
  }

  const saveRatings = (scoring: Record<string, StageRating>, rateable: readonly string[], required: boolean, clear: () => void) => {
    const chosen = Object.fromEntries(Object.entries(scoring).filter(([s]) => rateable.includes(s)))
    ask({
      intent: 'check',
      title: `Save ${Object.keys(chosen).length === 1 ? 'this rating' : 'these ratings'}?`,
      body: 'A rating is kept with the order and counts toward the person’s score. You can change it afterwards.',
      facts: Object.keys(chosen).map((s): [string, string] => [stageName(s), o.a[s] ? whoName(o.a[s]) : 'Nobody']),
      confirm: 'Save ratings',
      cancel: 'Back to scoring',
      onConfirm: () => {
        const r = markRated(me, o.id, chosen)
        if (!r.ok) throw new Refusal(r.why)
        clear()
        toast({
          title: 'Ratings saved',
          rec: o.id,
          ...(required && ratedForSending(o.id) ? { text: 'The order can now be marked Sent.' } : {}),
        })
      },
    })
  }

  return { field, setStage, assignAll, openCost, openDefect, finish, saveRatings }
}
