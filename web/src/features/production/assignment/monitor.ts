import { ASSIGN_STAGES } from '@/data/org'
import type { Person } from '@/data/types'
import { curStageOf, DOC_REQ, isHeld, orderPlan } from '@/domain/assignment/sla'
import { stageName } from '@/domain/company/naming'
import { statusName } from '@/domain/company/statuses'
import { availableAt } from '@/domain/leave/leave'
import type { DayLoad } from '@/domain/orders/dayLoad'
import type { EditedOrder } from '@/domain/orders/orders'
import type { DeskPerson } from '@/domain/orders/desk.api'
import { stageLabel } from '@/domain/orders/stageLabel'
import { whoName } from '@/domain/people/roster'
import { SOON_HOURS } from '@/shared/lib/due'

export type Cause = 'queue' | 'waiting' | 'upstream'

export interface Task {
  id: string
  order: string
  stage: string
  owner: string
  ownerId: string
  dept: string
  at: Date | null
  late: boolean
  risk: boolean
  reason: string
  cause: Cause
  hours: number
}

export interface Member {
  id: string
  name: string
  dept: string
  done: number
  pending: number
  carried: number
  cap: number
  late: number
  risk: number
  blocked: number
  hours: number
  away: boolean
}

export interface Totals {
  total: number
  done: number
  pending: number
  late: number
  risk: number
  safe: number
  blocked: number
  cap: number
  room: number
  hours: number
  pct: number
}

export interface Monitor {
  members: Member[]
  tasks: Task[]
  depts: string[]
}

const SOON_MS = SOON_HOURS * 3600_000

const timing = (at: Date | null, late: boolean, ref: Date) => ({ at, late, risk: !late && !!at && at.getTime() - ref.getTime() <= SOON_MS })

function reasonOf(o: EditedOrder, stage: string): [string, Cause] {
  if (stage === DOC_REQ) return ['Waiting for documents', 'waiting']
  if (isHeld(o.stt)) return [`On ${statusName(o.stt)}`, 'waiting']
  const cur = curStageOf(o)
  if (cur && ASSIGN_STAGES.indexOf(stage) > ASSIGN_STAGES.indexOf(cur)) {
    const holder = o.a[cur]
    return [`Still in ${stageName(cur)}${holder ? ` with ${whoName(holder)}` : ', nobody on it'}`, 'upstream']
  }
  return ['In the queue', 'queue']
}

const tally = (tasks: readonly Task[], id: string) => {
  const own = tasks.filter((t) => t.ownerId === id)
  return {
    late: own.filter((t) => t.late).length,
    risk: own.filter((t) => t.risk).length,
    blocked: own.filter((t) => t.cause !== 'queue').length,
    hours: own.reduce((n, t) => n + t.hours, 0),
  }
}

const pipe = (dept: string): number => {
  const i = ASSIGN_STAGES.map((s) => stageName(s)).indexOf(dept)
  return i < 0 ? ASSIGN_STAGES.length : i
}

const deptsOf = (members: readonly Member[]): string[] => [...new Set(members.map((m) => m.dept))].sort((a, b) => pipe(a) - pipe(b) || a.localeCompare(b))

export function seedMonitor(people: readonly Person[], loads: Readonly<Record<string, DayLoad>>, ref: Date): Monitor {
  const tasks: Task[] = []
  for (const p of people) {
    const dept = stageName(p.dep[0] ?? '')
    for (const item of loads[p.id]?.items ?? []) {
      if (item.fin) continue
      const row = orderPlan(item.o).rows.find((r) => r.stage === item.stage)
      const [reason, cause] = reasonOf(item.o, item.stage)
      tasks.push({
        id: `${item.o.id}:${item.stage}`,
        order: item.o.id,
        stage: stageName(item.stage),
        owner: p.n,
        ownerId: p.id,
        dept,
        ...timing(row?.at ?? null, !!row?.behind, ref),
        reason,
        cause,
        hours: row?.hours ?? 0,
      })
    }
  }
  const members = people.map((p): Member => {
    const l = loads[p.id]
    return {
      id: p.id,
      name: p.n,
      dept: stageName(p.dep[0] ?? ''),
      done: l?.done ?? 0,
      pending: Math.max(0, (l?.load ?? 0) - (l?.done ?? 0)),
      carried: l?.carried ?? 0,
      cap: p.cap,
      ...tally(tasks, p.id),
      away: !availableAt(p, ref),
    }
  })
  return { members, tasks, depts: deptsOf(members) }
}

export function serverMonitor(people: readonly DeskPerson[], names: ReadonlyMap<string, string>, caps: ReadonlyMap<string, number>, ref: Date): Monitor {
  const deptOf = (p: DeskPerson) => names.get(p.department_ids[0] ?? '') ?? 'No department'
  const tasks: Task[] = people.flatMap((p) => {
    const w = p.working
    if (!w) return []
    const at = w.checkpoint_at ? new Date(w.checkpoint_at) : null
    return [{ id: `${w.order_id}:${w.stage}`, order: w.number, stage: stageLabel(w.stage), owner: p.name, ownerId: p.account_id, dept: deptOf(p), ...timing(at, !!at && at < ref, ref), reason: 'Being worked now', cause: 'queue' as const, hours: 0 }]
  })
  const members = people.map((p): Member => {
    const own = tally(tasks, p.account_id)
    return {
      id: p.account_id,
      name: p.name,
      dept: deptOf(p),
      done: p.finished_today,
      pending: p.to_do,
      carried: 0,
      cap: caps.get(p.name) ?? 0,
      ...own,
      late: p.behind,
      blocked: p.state === 'waiting' ? 1 : 0,
      away: p.state === 'off' || p.state === 'leave',
    }
  })
  return { members, tasks, depts: deptsOf(members) }
}

export function totalsOf(members: readonly Member[]): Totals {
  const sum = (f: (m: Member) => number) => members.reduce((n, m) => n + f(m), 0)
  const done = sum((m) => m.done)
  const pending = sum((m) => m.pending)
  const late = sum((m) => m.late)
  const risk = sum((m) => m.risk)
  const total = done + pending
  return {
    total,
    done,
    pending,
    late,
    risk,
    safe: Math.max(0, pending - late - risk),
    blocked: sum((m) => m.blocked),
    cap: sum((m) => m.cap),
    room: sum((m) => Math.max(0, m.cap - m.done - m.pending)),
    hours: sum((m) => m.hours),
    pct: total ? Math.round((done / total) * 100) : 0,
  }
}

export const deptRows = (m: Monitor) =>
  m.depts
    .map((dept) => ({ dept, ...totalsOf(m.members.filter((x) => x.dept === dept)) }))
    .sort((a, b) => b.late - a.late || b.risk - a.risk || pipe(a.dept) - pipe(b.dept))

export const byUrgency = (members: readonly Member[]): Member[] =>
  [...members].sort((a, b) => b.late - a.late || b.risk - a.risk || pipe(a.dept) - pipe(b.dept) || a.name.localeCompare(b.name))
