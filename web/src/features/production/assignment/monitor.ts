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
import { spanText } from '@/shared/lib/format'

export type Watch = 'all' | 'risk' | 'late'

export interface Task {
  id: string
  order: string
  stage: string
  owner: string
  ownerId?: string
  dept: string
  at: Date | null
  late: boolean
  risk: boolean
  reason: string
  blocked: boolean
  hours?: number
}

export interface Member {
  id: string
  name: string
  dept: string
  done: number
  pending: number
  carried: number
  late: number
  risk: number
  blocked: number
  away: boolean
}

export interface Totals {
  total: number
  done: number
  pending: number
  late: number
  risk: number
  blocked: number
  pct: number
}

export interface Monitor {
  members: Member[]
  tasks: Task[]
  depts: string[]
}

const SOON_MS = SOON_HOURS * 3600_000

const timing = (at: Date | null, late: boolean, ref: Date) => ({ at, late, risk: !late && !!at && at.getTime() - ref.getTime() <= SOON_MS })

function reasonOf(o: EditedOrder, stage: string): [string, boolean] {
  if (stage === DOC_REQ) return ['Waiting for documents', true]
  if (isHeld(o.stt)) return [`On ${statusName(o.stt)}`, true]
  const cur = curStageOf(o)
  if (cur && ASSIGN_STAGES.indexOf(stage) > ASSIGN_STAGES.indexOf(cur)) {
    const holder = o.a[cur]
    return [`Still in ${stageName(cur)}${holder ? ` with ${whoName(holder)}` : ', nobody on it'}`, true]
  }
  return ['In the queue', false]
}

const tally = (tasks: readonly Task[], id: string) => {
  const own = tasks.filter((t) => t.ownerId === id)
  return { late: own.filter((t) => t.late).length, risk: own.filter((t) => t.risk).length, blocked: own.filter((t) => t.blocked).length }
}

export function seedMonitor(people: readonly Person[], loads: Readonly<Record<string, DayLoad>>, ref: Date): Monitor {
  const tasks: Task[] = []
  for (const p of people) {
    const dept = stageName(p.dep[0] ?? '')
    for (const item of loads[p.id]?.items ?? []) {
      if (item.fin) continue
      const row = orderPlan(item.o).rows.find((r) => r.stage === item.stage)
      const [reason, blocked] = reasonOf(item.o, item.stage)
      tasks.push({
        id: `${item.o.id}:${item.stage}`,
        order: item.o.id,
        stage: stageName(item.stage),
        owner: p.n,
        ownerId: p.id,
        dept,
        ...timing(row?.at ?? null, !!row?.behind, ref),
        reason,
        blocked,
        ...(row ? { hours: row.hours } : {}),
      })
    }
  }
  const members = people.map((p): Member => {
    const l = loads[p.id]
    return { id: p.id, name: p.n, dept: stageName(p.dep[0] ?? ''), done: l?.done ?? 0, pending: Math.max(0, (l?.load ?? 0) - (l?.done ?? 0)), carried: l?.carried ?? 0, ...tally(tasks, p.id), away: !availableAt(p, ref) }
  })
  return { members, tasks, depts: [...new Set(members.map((m) => m.dept))] }
}

export function serverMonitor(people: readonly DeskPerson[], names: ReadonlyMap<string, string>, ref: Date): Monitor {
  const deptOf = (p: DeskPerson) => names.get(p.department_ids[0] ?? '') ?? 'No department'
  const tasks: Task[] = people.flatMap((p) => {
    const w = p.working
    if (!w) return []
    const at = w.checkpoint_at ? new Date(w.checkpoint_at) : null
    return [{ id: `${w.order_id}:${w.stage}`, order: w.number, stage: stageLabel(w.stage), owner: p.name, ownerId: p.account_id, dept: deptOf(p), ...timing(at, !!at && at < ref, ref), reason: 'Being worked now', blocked: false }]
  })
  const members = people.map((p): Member => {
    const own = tally(tasks, p.account_id)
    return { id: p.account_id, name: p.name, dept: deptOf(p), done: p.finished_today, pending: p.to_do, carried: 0, late: p.behind, risk: own.risk, blocked: p.state === 'waiting' ? 1 : 0, away: p.state === 'off' || p.state === 'leave' }
  })
  return { members, tasks, depts: [...new Set(members.map((m) => m.dept))] }
}

export function totalsOf(members: readonly Member[]): Totals {
  const sum = (f: (m: Member) => number) => members.reduce((n, m) => n + f(m), 0)
  const done = sum((m) => m.done)
  const pending = sum((m) => m.pending)
  const total = done + pending
  return { total, done, pending, late: sum((m) => m.late), risk: sum((m) => m.risk), blocked: sum((m) => m.blocked), pct: total ? Math.round((done / total) * 100) : 0 }
}

const pipe = (dept: string): number => {
  const i = ASSIGN_STAGES.map((s) => stageName(s)).indexOf(dept)
  return i < 0 ? ASSIGN_STAGES.length : i
}

export const deptRows = (m: Monitor) =>
  m.depts
    .map((dept) => ({ dept, ...totalsOf(m.members.filter((x) => x.dept === dept)) }))
    .sort((a, b) => b.late - a.late || b.risk - a.risk || pipe(a.dept) - pipe(b.dept))

export const watched = (tasks: readonly Task[], watch: Watch): Task[] =>
  tasks
    .filter((t) => (watch === 'late' ? t.late : watch === 'risk' ? t.risk : true))
    .sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity) || a.order.localeCompare(b.order))

export const clockText = (t: Pick<Task, 'at' | 'late'>, ref: Date): string =>
  !t.at ? 'No checkpoint' : t.late ? `Late · ${spanText(ref.getTime() - t.at.getTime())}` : `Due in ${spanText(t.at.getTime() - ref.getTime())}`

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function memberNote(m: Member, tasks: readonly Task[]): string {
  const urgent = watched(tasks.filter((t) => t.ownerId === m.id && (t.late || t.risk)), 'all')
  const head = `You have ${plural(m.done + m.pending, 'task')} today: ${m.done} completed and ${m.pending} pending.`
  return urgent.length
    ? `${head} ${plural(urgent.length, 'task needs', 'tasks need')} priority: ${urgent.map((t) => t.order).join(', ')}. Work on late stages and the nearest checkpoints first, and flag any blocker.`
    : `${head} Every checkpoint is on track.`
}

export const leadNote = (dept: string, t: Totals): string =>
  `${dept} has ${t.late} delayed and ${t.risk} at-risk stage tasks. Review the earliest checkpoints, tell the people holding them, and move work to whoever has room. ${plural(t.blocked, 'task is', 'tasks are')} waiting on something outside the stage.`

export const SOON_WORDS = `Checkpoint due within ${SOON_HOURS}h`
