import type { Order } from '@/data/types'
import { curStageOf, isHeld, orderPlan } from '@/domain/assignment/sla'
import { checkpointClock } from '@/domain/orders/nextStep'
import { workingOn } from '@/domain/orders/orders'
import { isOpen, orderState } from '@/domain/orders/orderState'
import { ownerOf } from '@/domain/orders/ordersFilter'
import { spanText } from '@/shared/lib/format'

export const SIGNALS = [
  ['note', 'Has a note'],
  ['charge', 'Charge recorded'],
] as const

export function orderSignals(o: Order): string[] {
  if (o.srv) return []
  const w = workingOn(o.id)
  return [...(w.notes.length ? ['note'] : []), ...(w.costs.length ? ['charge'] : [])]
}

export function signalText(o: Order): string {
  if (o.srv) return ''
  const w = workingOn(o.id)
  const part = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? '' : 's'}` : '')
  return [part(w.notes.length, 'note'), part(w.costs.length, 'charge')].filter(Boolean).join(' · ')
}

const currentRow = (o: Order) => o.srv?.stages.find((s) => s.status !== 'finished')

export function stageLine(o: Order, at: Date, stageName: (k: string) => string): string {
  if (!isOpen(o)) return ''
  if (isHeld(o.stt)) {
    const from = curStageOf(o)
    const paused = o.srv?.pausedIso ? Date.parse(o.srv.pausedIso) : NaN
    return [from ? `from ${stageName(from)}` : '', Number.isNaN(paused) ? '' : `waiting ${spanText(at.getTime() - paused)}`].filter(Boolean).join(' · ')
  }
  if (o.srv) {
    const row = currentRow(o)
    if (!row?.checkpoint) return ''
    const behind = o.srv.slaStanding === 'at_risk' || o.srv.slaStanding === 'breached'
    return `by ${checkpointClock(row.checkpoint)} · ${behind ? 'behind its checkpoint' : 'on track'}`
  }
  const cur = orderPlan(o).rows.find((r) => r.current)
  return cur ? `by ${checkpointClock(cur.at)} · ${cur.behind ? 'behind its checkpoint' : 'on track'}` : ''
}

export function withOf(o: Order, at: Date, name: (id: string) => string): { who: string; state: string } {
  if (!isOpen(o)) return { who: '', state: '' }
  if (o.srv) {
    const row = currentRow(o)
    if (!row?.assignee) return { who: 'Nobody yet', state: '' }
    const state = isHeld(o.stt) ? 'waiting' : row.workingSince ? `working ${spanText(at.getTime() - row.workingSince.getTime())}` : 'not started'
    return { who: row.assigneeName ?? name(row.assignee), state }
  }
  const holder = ownerOf(o)
  return holder ? { who: name(holder), state: isHeld(o.stt) ? 'waiting' : '' } : { who: 'Nobody yet', state: '' }
}

export const toneOf = (o: Order, at: Date): 'late' | 'waiting' | undefined =>
  isOpen(o) && isHeld(o.stt) ? 'waiting' : orderState(o, at) === 'late' ? 'late' : undefined
