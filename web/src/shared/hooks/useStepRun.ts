import { useState } from 'react'
import type { NextStep } from '@/domain/orders/nextStep'
import type { EditedOrder } from '@/domain/orders/orders'
import { finishStage, setOrderField } from '@/domain/orders/orderWrites'
import { markRated, rateRefusal } from '@/domain/orders/ratings'
import { useStageName } from '@/domain/company/naming'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { moveTargets } from '@/domain/orders/orderMoves'
import { useOrderWrites } from '@/domain/orders/useOrdersServer'
import type { MoveRating } from '@/domain/orders/orders.api'
import { useWorkflow } from '@/domain/company/workflow'
import { statusKey } from '@/domain/clients/clients.map'
import { useBook } from '@/domain/clients/clientBook'
import { useSession } from '@/domain/auth/SessionProvider'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { DOC_REQ, STAGE_STATUS } from '@/domain/assignment/sla'
import type { OrderStatus } from '@/data/types'
import type { WaitingOn } from '@/data/workflow'
import { useUi } from '@/shared/ui/UiProvider'
import { checkedBy, hereOf, stageNameOf } from '@/domain/orders/stepView'

export type StepKey = NextStep['actions'][number]['key']

export interface StepInput {
  note?: string
  score?: number
  defect?: string
  delivery?: string
  code?: string
  reason?: string
  waitingOn?: WaitingOn | null
}

const DONE: Partial<Record<StepKey, string>> = {
  start: 'Work started',
  pause: 'Work paused',
  finish: 'Passed on',
  'move-on': 'Moved on',
  upload: 'Upload started',
  'mark-sent': 'Marked sent',
  'rate-pass': 'Rated and passed on',
  'send-back': 'Sent back',
  wait: 'Moved to waiting',
  resume: 'Taken off waiting',
  'move-to': 'Moved',
}

const NOT_HERE = 'This step could not be taken from here. Reload the order and try again.'

export function useStepRun(o: EditedOrder, stage: string | null) {
  const { me } = useSession()
  const writes = useOrderWrites()
  const { statusDetail } = useBook()
  const statuses = useStatuses()
  const { toast } = useUi()
  const [busy, setBusy] = useState(false)
  const stageName = useStageName()
  const waitCodes = useWorkflow().statuses.map((s) => s.code)
  const srv = o.srv
  const name = (code: string) => statusName(statusKey(code), statuses)

  const seedRun = (key: StepKey, i: StepInput, tell: (spec: ToastSpec) => void): string | null => {
    const stt = (code: string) => setOrderField(me, o.id, 'stt', statusKey(code) as OrderStatus, i.reason)
    const finish = (): string | null => {
      const r = finishStage(me, o.id, i.reason || i.note || '')
      if (!r.done) return r.why
      tell({ title: `${stageName(r.from)} finished`, rec: o.id, text: r.to === 'Sent' ? 'Sent to the client.' : `Handed to ${stageName(r.to)}.` })
      return null
    }
    const checked = checkedBy(stage)
    if (key === 'rate-pass' && checked) {
      const worked = stageNameOf(checked)
      const s = i.score ?? 0
      const r = markRated(me, o.id, { [worked]: { who: o.a[worked] ?? '', scores: { acc: s, comp: s, fmt: s }, comment: i.defect?.trim() ?? '' } })
      return r.ok ? finish() : r.why
    }
    if (key === 'finish' || key === 'mark-sent' || key === 'move-on') return finish()
    if (key === 'send-back' && checked) {
      const worked = stageNameOf(checked)
      const s = i.score ?? 0
      const moved = (s ? rateRefusal(me, o, worked) : null) ?? stt(checked)
      if (moved || !s) return moved
      const rated = markRated(me, o.id, { [worked]: { who: o.a[worked] ?? '', scores: { acc: s, comp: s, fmt: s }, comment: i.defect?.trim() ?? '' } })
      return rated.ok ? null : rated.why
    }
    if ((key === 'wait' || key === 'move-to') && i.code) return stt(i.code)
    if (key === 'resume' && o.stt === 'docreq' && o.a[DOC_REQ] === me.id) return finish()
    if (key === 'resume') return setOrderField(me, o.id, 'stt', (o.was ?? STAGE_STATUS[stageNameOf(stage ?? '')] ?? o.stt))
    return NOT_HERE
  }

  const serverRun = async (key: StepKey, i: StepInput): Promise<string | null> => {
    if (!srv) return null
    const onward = moveTargets(srv, Object.values(statusDetail))[0]
    const forward = onward ? statusKey(onward) : ''
    const go = async (to: string, reason = '', note = '', delivery = '', on?: WaitingOn, rating?: MoveRating) => (await writes.move(o, to, reason, note, delivery, on, rating)).failure?.message ?? null
    const at = stage ?? hereOf(srv, waitCodes)
    if (key === 'start') return (await writes.start(o, at)).failure?.message ?? null
    if (key === 'pause') return (await writes.pause(o, at)).failure?.message ?? null
    const nowhere = 'This order has nowhere to move on to from here, or the statuses could not be read. Reload to try again.'
    if (key === 'finish' || key === 'move-on' || key === 'upload') return forward ? go(forward, i.reason ?? '', i.note ?? '') : nowhere
    if (key === 'mark-sent') return go('sent', '', i.note ?? '', i.delivery ?? 'email')
    const checked = checkedBy(stage)
    if (key === 'rate-pass' && checked) {
      if (!forward) return nowhere
      const row = srv.stages.find((s) => s.stage === at)
      const opened = row?.status === 'assigned' ? (await writes.start(o, at)).failure?.message : null
      if (opened) return opened
      const defect = i.defect?.trim()
      return go(forward, '', i.note ?? '', '', undefined, { score: i.score ?? 0, ...(defect ? { note: defect } : {}) })
    }
    if (key === 'send-back' && checked) {
      const defect = i.defect?.trim()
      return go(statusKey(checked), i.reason ?? '', '', '', undefined, i.score ? { score: i.score, ...(defect ? { note: defect } : {}) } : undefined)
    }
    if ((key === 'wait' || key === 'move-to') && i.code === 'canceled') return (await writes.cancel(o, i.reason ?? '', '')).failure?.message ?? null
    if ((key === 'wait' || key === 'move-to') && i.code) return go(statusKey(i.code), i.reason ?? '', '', '', i.waitingOn ?? undefined)
    if (key === 'resume' && srv.resume) return go(statusKey(srv.resume), i.reason ?? '')
    return NOT_HERE
  }

  const run = async (key: StepKey, i: StepInput = {}): Promise<string | null> => {
    setBusy(true)
    let told = false
    const refused = srv ? await serverRun(key, i) : seedRun(key, i, (spec) => {
      told = true
      toast(spec)
    })
    setBusy(false)
    if (!refused && !told) {
      const to = i.code ? name(i.code) : null
      toast({ title: key === 'move-to' && to ? `Moved to ${to}` : key === 'wait' && to ? `Moved to ${to}` : (DONE[key] ?? 'Done'), rec: o.id })
    }
    return refused
  }

  return { run, busy, waitName: name }
}
