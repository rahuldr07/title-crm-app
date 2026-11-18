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

export type TeamViewKey = 'look' | 'all' | 'working' | 'idle'

const IN_VIEW: Record<TeamViewKey, (p: DeskPerson, now: Date) => boolean> = {
  look: needsALook,
  all: () => true,
  working: (p) => p.state === 'working',
  idle: (p) => p.state === 'idle',
}

export const teamView = (rows: readonly DeskPerson[], view: TeamViewKey, now: Date): DeskPerson[] => deskSort(rows.filter((p) => IN_VIEW[view](p, now)), now)

export const teamCounts = (rows: readonly DeskPerson[], now: Date) => ({
  working: rows.filter((p) => IN_VIEW.working(p, now)).length,
  look: rows.filter((p) => needsALook(p, now)).length,
  idle: rows.filter((p) => IN_VIEW.idle(p, now)).length,
  doneToday: rows.reduce((n, p) => n + p.finished_today, 0),
})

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

const DESK_STAGES = ['search', 'search_qc', 'typing', 'typing_qc', 'rts'] as const

export interface StageTile {
  stage: string
  label: string
  working: string[]
  over: number
  idle: number
}

export function stageSummary(people: readonly DeskPerson[], departments: readonly { id: string; name: string }[], now: Date): StageTile[] {
  return DESK_STAGES.map((stage) => {
    const label = stageLabel(stage)
    const home = new Set(departments.filter((d) => d.name.trim().toLowerCase() === label.toLowerCase()).map((d) => d.id))
    const on = people.filter((p) => p.state === 'working' && p.working?.stage === stage)
    return {
      stage,
      label,
      working: on.map((p) => p.name),
      over: on.filter((p) => overCheckpoint(p, now)).length,
      idle: people.filter((p) => p.state === 'idle' && p.department_ids.some((d) => home.has(d))).length,
    }
  })
}
