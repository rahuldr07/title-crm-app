import { stageName } from '@/domain/company/naming'
import { DOC_REQ, STAGE_STATUS, curStageOf, isHeld } from '@/domain/assignment/sla'
import { can } from '@/domain/auth/permissions'
import { whoName } from '@/domain/people/roster'
import { ASSIGN_STAGES } from '@/data/org'
import type { OrderStatus } from '@/data/types'
import { change, logged, orderAsEdited, orderById, type EditedOrder, type OrderActor } from './orders'
import type { Finish } from './orderWrites'

export const heldFrom = (id: string, next: unknown): OrderStatus | undefined => {
  const base = orderById(id)
  if (!base || (!isHeld(next as OrderStatus) && next !== 'canc')) return undefined
  const o = orderAsEdited(base)
  if (isHeld(o.stt) || o.stt === 'canc') return o.was
  const stage = curStageOf(o)
  return stage ? STAGE_STATUS[stage] : undefined
}

export function finishDocReq(actor: OrderActor, o: EditedOrder): Finish {
  const holder = o.a[DOC_REQ]
  if (holder !== actor.id && !can(actor, 'assign')) {
    return {
      done: false,
      why: holder
        ? `${stageName(DOC_REQ)} on ${o.id} is ${whoName(holder)}’s to finish. Someone who assigns work can finish it for them.`
        : `${stageName(DOC_REQ)} on ${o.id} has nobody on it yet. Someone who assigns work can give it to someone on the Assignment tab.`,
    }
  }
  const stage = curStageOf(o)
  const back = o.was ?? (stage ? STAGE_STATUS[stage] : undefined) ?? 'search'
  const to = ASSIGN_STAGES.find((s) => STAGE_STATUS[s] === back) ?? stageName(DOC_REQ)
  change(o.id, (w) => ({
    ...w,
    edits: { ...w.edits, stt: back },
    was: undefined,
    events: logged(w, { by: actor.n, what: `${stageName(DOC_REQ)} finished`, detail: `Back to ${stageName(to)}` }),
  }))
  return { done: true, from: DOC_REQ, to }
}
