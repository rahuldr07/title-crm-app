import type { Order } from '@/data/types'
import { curStageOf, isHeld, orderPlan } from '@/domain/assignment/sla'
import { checkpointClock } from '@/domain/orders/nextStep'
import { deskWords } from '@/domain/orders/desk'
import { workingOn } from '@/domain/orders/orders'
import { isOpen, orderState } from '@/domain/orders/orderState'
import { ownerOf } from '@/domain/orders/ordersFilter'
import { now } from '@/shared/lib/clock'
import { spanText } from '@/shared/lib/format'

export const SIGNALS = [
  ['note', 'Has a note'],
  ['charge', 'Charge recorded'],
] as const

export function orderSignals(o: Order): string[] {
  if (o.srv) return o.srv.charges ? ['charge'] : []
  const w = workingOn(o.id)
  return [...(w.notes.length ? ['note'] : []), ...(w.costs.length ? ['charge'] : [])]
}

const part = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? '' : 's'}` : '')

export function signalText(o: Order): string {
  if (o.srv) return [o.srv.sentBack && isOpen(o) ? 'sent back' : '', part(o.srv.charges, 'charge')].filter(Boolean).join(' · ')
  const w = workingOn(o.id)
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
    return `by ${checkpointClock(row.checkpoint)} · ${o.srv.sentBack ? 'sent back' : behind ? 'behind its checkpoint' : 'on track'}`
  }
  const cur = orderPlan(o).rows.find((r) => r.current)
  return cur ? `by ${checkpointClock(cur.at)} · ${cur.behind ? 'behind its checkpoint' : 'on track'}` : ''
}

const NOBODY = 'Nobody yet'

export function withOf(o: Order, at: Date, name: (id: string) => string): { who: string; state: string } {
  if (!isOpen(o)) return { who: '', state: '' }
  if (o.srv) {
    const row = currentRow(o)
    const holder = o.srv.holder
    const id = holder?.id ?? row?.assignee
    if (!id) return { who: NOBODY, state: '' }
    const desk = holder?.state && holder.state !== 'working' ? deskWords(holder.state).toLowerCase() : 'not started'
    const state = isHeld(o.stt) ? 'waiting' : row?.workingSince ? `working ${spanText(at.getTime() - row.workingSince.getTime())}` : desk
    return { who: holder?.name ?? row?.assigneeName ?? name(id), state }
  }
  const holder = ownerOf(o)
  return holder ? { who: name(holder), state: isHeld(o.stt) ? 'waiting' : '' } : { who: NOBODY, state: '' }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function yourPart(o: Order, viewerId: string, name: (id: string) => string, stageName: (k: string) => string): { mine: boolean; line: string } {
  if (!isOpen(o)) return { mine: false, line: o.done ? 'Sent to the client' : '' }
  const w = withOf(o, now(), name)
  if (ownerOf(o) === viewerId) return { mine: true, line: isHeld(o.stt) ? 'Stopped by you' : cap(w.state) }
  const stage = curStageOf(o)
  const at = stage ? ` at ${stageName(stage)}` : ''
  return { mine: false, line: w.who === NOBODY ? `${NOBODY}${at}` : `With ${w.who}${at}` }
}

export const toneOf = (o: Order, at: Date): 'late' | 'waiting' | undefined =>
  isOpen(o) && isHeld(o.stt) ? 'waiting' : orderState(o, at) === 'late' ? 'late' : undefined
