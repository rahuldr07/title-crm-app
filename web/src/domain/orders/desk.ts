import type { DeskPerson, DeskState, TimeWorked } from './desk.api'
import { stageLabel } from './orders.map'

const WORDS: Record<DeskState, string> = {
  working: 'Working',
  idle: 'Idle',
  waiting: 'Between orders',
  done: 'Done for today',
  off: 'Off shift',
  leave: 'On leave',
}

export const deskWords = (state: DeskState): string => WORDS[state]

export const overCheckpoint = (p: DeskPerson, now: Date): boolean =>
  p.state === 'working' && !!p.working?.checkpoint_at && new Date(p.working.checkpoint_at) < now

export const needsALook = (p: DeskPerson, now: Date): boolean => p.state === 'idle' || overCheckpoint(p, now)

export function deskTone(p: DeskPerson, now: Date): 'ok' | 'warn' | 'bad' | undefined {
  if (overCheckpoint(p, now)) return 'bad'
  if (p.state === 'idle') return 'warn'
  return p.state === 'working' ? 'ok' : undefined
}

const rank = (p: DeskPerson, now: Date): number => (needsALook(p, now) ? 0 : p.state === 'working' ? 1 : 2)

export const deskSort = (people: readonly DeskPerson[], now: Date): DeskPerson[] =>
  [...people].sort((a, b) => rank(a, now) - rank(b, now) || a.name.localeCompare(b.name))

export interface TimeSummary {
  seconds: number
  orders: number
  stages: [string, number][]
}

export function timeSummary(all: readonly TimeWorked[], person: string | undefined): TimeSummary {
  const rows = all.filter((r) => r.person_id === person)
  return {
    seconds: rows.reduce((n, r) => n + r.seconds, 0),
    orders: rows.reduce((n, r) => n + r.orders, 0),
    stages: rows.map((r): [string, number] => [stageLabel(r.stage), r.seconds]).sort((a, b) => b[1] - a[1]),
  }
}
