import { AVAIL } from '@/data/people'
import type { Person } from '@/data/types'
import { STAGE_LABEL, type WireCapacity, type WireStageCode } from '@/domain/assignment/assignment.api'
import { stageName } from '@/domain/company/naming'
import { availOn, availableAt, staffDay } from '@/domain/leave/leave'
import type { DayLoad } from '@/domain/orders/dayLoad'
import { labelOf } from '@/shared/lib/format'

export interface LoadRow {
  id: string
  name: string
  dept: string
  carried: number
  given: number
  done: number
  load: number
  target: number
  away?: string
}

export function seedLoad(people: readonly Person[], loads: Readonly<Record<string, DayLoad>>, now: Date): LoadRow[] {
  return people.map((p) => {
    const l = loads[p.id]
    const avail = availOn(p, staffDay(now))
    const free = availableAt(p, now)
    return {
      id: p.id,
      name: p.n,
      dept: stageName(p.dep[0] ?? ''),
      carried: l?.carried ?? 0,
      given: l?.given ?? 0,
      done: l?.done ?? 0,
      load: l?.load ?? 0,
      target: p.cap,
      ...(free ? {} : { away: labelOf(AVAIL, avail)[0] }),
    }
  })
}

export const serverLoad = (data: WireCapacity): LoadRow[] =>
  data.people.map((p) => ({
    id: p.staff_member_id,
    name: p.name,
    dept: STAGE_LABEL[p.departments[0] as WireStageCode] ?? p.departments[0] ?? 'No department',
    carried: 0,
    given: p.load,
    done: 0,
    load: p.load,
    target: p.target,
    ...(p.available ? {} : { away: 'Away today' }),
  }))

const sum = (rows: readonly LoadRow[], of: (r: LoadRow) => number): number => rows.reduce((n, r) => n + of(r), 0)

export function deptLoad(rows: readonly LoadRow[]): { dept: string; load: number; target: number; inn: number; all: number }[] {
  return [...new Set(rows.map((r) => r.dept))].map((dept) => {
    const all = rows.filter((r) => r.dept === dept)
    const inn = all.filter((r) => !r.away)
    return { dept, load: sum(inn, (r) => r.load), target: sum(inn, (r) => r.target), inn: inn.length, all: all.length }
  })
}

export const loadText = (load: number, target: number): string => (target > 0 ? `${load} of ${target}` : String(load))

export const deptRoom = (d: { load: number; target: number; inn: number }): string =>
  !d.inn ? 'Nobody available' : d.target <= 0 ? 'No target set' : d.target > d.load ? `Room for ${d.target - d.load}` : 'Full'

export const personRoom = (r: LoadRow): string => (r.target <= 0 ? 'no target set' : r.target > r.load ? `room for ${r.target - r.load}` : 'At target')

export const canTakeMore = (d: { load: number; target: number; inn: number }): string =>
  !d.inn ? 'Nobody available' : d.target <= 0 ? 'No target set' : d.target > d.load ? `${d.target - d.load} more task${d.target - d.load === 1 ? '' : 's'}` : 'Full'
