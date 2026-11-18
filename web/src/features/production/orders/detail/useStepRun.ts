import { useState } from 'react'
import type { NextStep } from '@/domain/orders/nextStep'
import type { EditedOrder } from '@/domain/orders/orders'
import { addNote, finishStage, setOrderField } from '@/domain/orders/orderWrites'
import { markRated } from '@/domain/orders/ratings'
import { statusRefusal } from '@/domain/orders/statusMoves'
import { useStageName } from '@/domain/company/naming'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { moveTargets } from '@/domain/orders/orderMoves'
import { useOrderWrites } from '@/domain/orders/useOrdersServer'
import { useRateOrder } from '@/domain/quality/useQualityServer'
import { statusKey } from '@/domain/clients/clients.map'
import { useBook } from '@/domain/clients/clientBook'
import { useSession } from '@/domain/auth/SessionProvider'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { STAGE_STATUS } from '@/domain/assignment/sla'
import type { OrderStatus } from '@/data/types'
import { useUi } from '@/shared/ui/UiProvider'
import { checkedBy, hereOf, stageNameOf } from './orderView'

export type StepKey = NextStep['actions'][number]['key']

export interface StepInput {
  note?: string
  score?: number
  defect?: string
  delivery?: string
  code?: string
  reason?: string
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

export function useStepRun(o: EditedOrder, stage: string | null) {
  const { me } = useSession()
  const writes = useOrderWrites()
  const rate = useRateOrder()
  const { statusDetail } = useBook()
  const statuses = useStatuses()
  const { toast } = useUi()
  const [busy, setBusy] = useState(false)
  const stageName = useStageName()
  const srv = o.srv
  const name = (code: string) => statusName(statusKey(code), statuses)

  const seedRun = (key: StepKey, i: StepInput, tell: (spec: ToastSpec) => void): string | null => {
    const stt = (code: string) => setOrderField(me, o.id, 'stt', statusKey(code) as OrderStatus, i.reason)
    const finish = (): string | null => {
      if (i.note?.trim()) {
        const refused = addNote(me, o.id, i.note.trim())
        if (refused) return refused
      }
      const before = o.stt
      const r = finishStage(me, o.id)
      if (!r.done) return r.why
      const undo = statusRefusal(me, o.id, before) === null ? () => void setOrderField(me, o.id, 'stt', before) : null
      tell({
        title: `${stageName(r.from)} finished`,
        rec: o.id,
        text: r.to === 'Sent' ? 'Sent to the client.' : `Handed to ${stageName(r.to)}.`,
        ...(undo ? { action: { label: 'Undo', undo: true, on: undo } } : {}),
      })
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
    if (key === 'send-back' && checked) return stt(checked)
    if ((key === 'wait' || key === 'move-to') && i.code) return stt(i.code)
    if (key === 'resume') return setOrderField(me, o.id, 'stt', (o.was ?? STAGE_STATUS[stageNameOf(stage ?? '')] ?? o.stt))
    return null
  }

  const serverRun = async (key: StepKey, i: StepInput): Promise<string | null> => {
    if (!srv) return null
    const forward = statusKey(moveTargets(srv, Object.values(statusDetail))[0] ?? '')
    const go = async (to: string, reason = '', note = '', delivery = '') => (await writes.move(o, to, reason, note, delivery)).failure?.message ?? null
    const at = stage ?? hereOf(srv)
    if (key === 'start') return (await writes.start(o, at)).failure?.message ?? null
    if (key === 'pause') return (await writes.pause(o, at)).failure?.message ?? null
    if (key === 'finish' || key === 'move-on' || key === 'upload') return go(forward, '', i.note ?? '')
    if (key === 'mark-sent') return go('sent', '', i.note ?? '', i.delivery ?? 'email')
    const checked = checkedBy(stage)
    if (key === 'rate-pass' && checked) {
      const s = i.score ?? 0
      const refused = await rate(srv.uuid, { stage: checked, accuracy: s, completeness: s, format: s, ...(i.defect?.trim() ? { note: i.defect.trim() } : {}) })
      return refused ?? go(forward, '', i.note ?? '')
    }
    if (key === 'send-back' && checked) return go(statusKey(checked), i.reason ?? '')
    if ((key === 'wait' || key === 'move-to') && i.code === 'canceled') return (await writes.cancel(o, i.reason ?? '', '')).failure?.message ?? null
    if ((key === 'wait' || key === 'move-to') && i.code) return go(statusKey(i.code), i.reason ?? '')
    if (key === 'resume' && srv.resume) return go(statusKey(srv.resume), i.reason ?? '')
    return null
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
