import { stageName } from '@/domain/company/naming'
import { ASSIGN_STAGES, PAIRS } from '@/data/org'
import type { OrderStatus } from '@/data/types'
import { STAGE_STATUS, curIdx, curStageOf, isHeld } from '@/domain/assignment/sla'
import { can, refusal } from '@/domain/auth/permissions'
import { currentStatuses, statusName } from '@/domain/company/statuses'
import { whoName } from '@/domain/people/roster'
import { statusCode, statusKey } from '@/domain/clients/clients.map'
import { orderAsEdited, orderById, type EditedOrder, type OrderActor } from './orders'
import { sendingRefusal } from './ratings'
import { WAITS } from '@/data/workflow'

const LAST = ASSIGN_STAGES[ASSIGN_STAGES.length - 1] ?? ''

const EVERY = 'someone who sees every order'

const holderWaits = (stage: string): string[] =>
  Object.entries(WAITS[statusCode(STAGE_STATUS[stage] ?? '')] ?? {})
    .filter(([, who]) => who === 'holder')
    .map(([code]) => statusKey(code))

function ownMoves(actor: OrderActor, o: EditedOrder): string[] {
  const cur = curStageOf(o)
  if (!cur || o.a[cur] !== actor.id) return []
  const waits = holderWaits(cur)
  if (isHeld(o.stt)) return waits.includes(o.stt) ? [STAGE_STATUS[cur] ?? '', ...waits].filter(Boolean) : []
  const next = ASSIGN_STAGES[ASSIGN_STAGES.indexOf(cur) + 1]
  const checked = PAIRS[cur]
  return [...[STAGE_STATUS[cur], next ? STAGE_STATUS[next] : 'sent', checked ? STAGE_STATUS[checked] : undefined].filter((k): k is OrderStatus => !!k), ...waits]
}

function movesWhy(actor: OrderActor, o: EditedOrder): string {
  const cur = curStageOf(o)
  if (isHeld(o.stt)) {
    const lifter = cur && holderWaits(cur).includes(o.stt) ? `whoever holds ${stageName(cur)} or ` : ''
    return `${o.id} is on ${statusName(o.stt)}, so it waits there until ${lifter}${EVERY} takes it off ${statusName(o.stt)}.`
  }
  const own = ownMoves(actor, o)
  const onward = own[1]
  if (onward && cur)
    return `You hold ${stageName(cur)}, so you can move ${o.id} on to ${statusName(onward)} when your part is done${holderWaits(cur).length ? ', or put it on a waiting status' : ''}. Cancelling it or moving it anywhere else is for ${EVERY}.`
  const holder = cur ? o.a[cur] : null
  return `${o.id} is on ${cur ? stageName(cur) : statusName(o.stt)}${holder ? `, which is ${whoName(holder)}’s` : ''}, so its status is not yours to move. You can move an order on from a stage you hold while it is on that stage; anything else is for ${EVERY}.`
}

const stageAt = (k: string | undefined): number => ASSIGN_STAGES.findIndex((s) => STAGE_STATUS[s] === k)

const reach = (o: EditedOrder): number => (o.stt === 'canc' ? Math.max(0, stageAt(o.was)) : curIdx(o))

function reopenRefusal(o: EditedOrder, next: string): string | null {
  if (o.stt !== 'canc' || next === 'canc' || isHeld(next as OrderStatus)) return null
  const at = stageAt(next)
  if (at >= 0 && at <= reach(o)) return null
  const left = stageName(ASSIGN_STAGES[reach(o)] ?? '')
  return `${o.id} was cancelled on ${left}, so it comes back on ${left} or an earlier stage, and finishing that stage moves it on.`
}

function backRefusal(o: EditedOrder, next: string, reason: string | undefined): string | null {
  const cur = curStageOf(o)
  const checked = cur ? PAIRS[cur] : undefined
  return checked && next === STAGE_STATUS[checked] && !isHeld(o.stt) && !reason?.trim() ? `Sending work back to ${stageName(checked)} needs a reason: say what needs fixing.` : null
}

function refusalOn(actor: OrderActor, o: EditedOrder, next: string, reason?: string): string | null {
  if (next === o.stt) return null
  const reopen = reopenRefusal(o, next)
  if (reopen) return reopen
  if (next === 'canc') {
    const refused = refusal(actor, 'all', 'Cancelling an order')
    if (refused) return refused
  }
  if (next === 'sent') {
    if (!can(actor, 'all') && o.a[LAST] !== actor.id)
      return `Marking ${o.id} Sent is for whoever holds ${LAST} on it${o.a[LAST] ? ` (${whoName(o.a[LAST])})` : ''}, or ${EVERY}.`
    if (!can(actor, 'all') && !ownMoves(actor, o).includes('sent')) return movesWhy(actor, o)
    return sendingRefusal(o.id)
  }
  if (can(actor, 'all')) return null
  if (ownMoves(actor, o).includes(next)) return backRefusal(o, next, reason)
  return movesWhy(actor, o)
}

export function statusRefusal(actor: OrderActor, id: string, next: string, reason?: string): string | null {
  const base = orderById(id)
  return base ? refusalOn(actor, orderAsEdited(base), next, reason) : 'That order is not here.'
}

const ONWARD = 'Finishing the stage at the top of the page moves the order on. Here it can go on hold or to an exception, back to an earlier stage, or be cancelled.'

function offered(o: EditedOrder, k: string): boolean {
  const at = stageAt(k)
  return k === o.stt || k === 'canc' || isHeld(k as OrderStatus) || (at >= 0 && at <= reach(o))
}

export function statusChoices(actor: OrderActor, o: EditedOrder): { keys: string[]; why: string | null } {
  const keys = currentStatuses()
    .map(([k]) => k)
    .filter((k) => offered(o, k) && refusalOn(actor, o, k) === null)
  return { keys, why: !can(actor, 'all') ? movesWhy(actor, o) : o.done || o.stt === 'canc' ? null : ONWARD }
}
