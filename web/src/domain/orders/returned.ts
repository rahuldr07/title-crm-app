import { PAIRS } from '@/data/org'
import { curStageOf, isHeld } from '@/domain/assignment/sla'
import { stageName } from '@/domain/company/naming'
import { workingOn, type EditedOrder, type OrderEvent } from './orders'

type Logged = Pick<OrderEvent, 'by' | 'what' | 'detail'>

const QUIET = / (started|paused)$|^Note added$|^Cost added$/

export interface Returned {
  by: string
  text: string
}

const lastSaid = (events: readonly Logged[]): Logged | undefined => [...events].reverse().find((e) => !QUIET.test(e.what))

const said = (e: Logged): string => e.detail.split(' · ').slice(1).join(' · ')

export function returnedNote(events: readonly Logged[], here: string, checker: string | null): Returned | null {
  const last = lastSaid(events)
  if (!last || !checker) return null
  const from = last.detail.split(' · ')[0]
  const moved = last.what === `Moved to ${here}` && from === `from ${checker}`
  const edited = last.what === 'Stage edited' && from === here
  return (moved || edited) && said(last) ? { by: last.by, text: said(last) } : null
}

export function sentBackNote(events: readonly Logged[]): Returned | null {
  const last = lastSaid(events)
  return last?.what.startsWith('Moved to ') && said(last) ? { by: last.by, text: said(last) } : null
}

export function seedReturned(o: EditedOrder): Returned | null {
  const cur = o.done || isHeld(o.stt) ? null : curStageOf(o)
  const checker = cur ? Object.keys(PAIRS).find((k) => PAIRS[k] === cur) : undefined
  return cur && checker ? returnedNote(workingOn(o.id).events, stageName(cur), stageName(checker)) : null
}
