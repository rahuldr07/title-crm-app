import type { ChipKind, DayMark, Dept, Person } from '@/data/types'
import { can } from '@/domain/auth/permissions'
import { stageName } from '@/domain/company/naming'
import { isAvailable, isCheckedIn, presenceOf, PRESENCE, startsAt } from '@/domain/attendance/presence'
import { stillToDo, type DayLoad } from '@/domain/orders/dayLoad'
import { deskPlan, deskWords, needsALook, overCheckpoint, seedLook, type TeamViewKey } from '@/domain/orders/desk'
import type { DeskPerson } from '@/domain/orders/desk.api'
import { addressOf } from '@/domain/orders/orders'
import { stageLabel } from '@/domain/orders/stageLabel'
import { fmtDate, fmtTime, iso, spanText } from '@/shared/lib/format'
import { dayLabel, istClock, istDay, zoneLabel } from '@/shared/lib/ist'

export type TeamTab = 'now' | 'load' | 'place' | 'give' | 'given' | 'monitor'

const TEAM_TABS: [TeamTab, string][] = [
  ['now', 'Now'],
  ['load', 'Today’s workload'],
  ['place', 'Unassigned'],
  ['give', 'Ready to assign'],
  ['given', 'Assigned'],
  ['monitor', 'Work monitor'],
]

const MAIN_TABS: [TeamTab, string][] = [
  ['now', 'Now'],
  ['load', 'Today’s load'],
  ['place', 'Nobody on it'],
  ['give', 'To give out'],
  ['given', 'Given out'],
  ['monitor', 'Work monitor'],
]

export const teamTabs = (reference: boolean): [TeamTab, string][] => (reference ? TEAM_TABS : MAIN_TABS)

export const tabOf = (keyOrLabel: string | undefined): TeamTab => [...TEAM_TABS, ...MAIN_TABS].find(([k, l]) => k === keyOrLabel || l === keyOrLabel)?.[0] ?? 'now'

const OLD_TABS: Record<string, TeamTab | 'Rules' | 'Levels'> = { Exceptions: 'place', Capacity: 'load', Rules: 'Rules', Levels: 'Levels' }

export function oldTeam(part: string | undefined, tab: string | undefined): { to: string; params?: Record<string, string>; search: Record<string, string> } | null {
  const next = tab && Object.hasOwn(OLD_TABS, tab) ? OLD_TABS[tab] : undefined
  if (part === undefined && !next) return null
  if (next === 'Rules' || next === 'Levels') return { to: '/settings/$section', params: { section: 'assignment' }, search: { tab: next } }
  return { to: '/team', search: next ? { tab: next } : {} }
}

const TEAM_VIEWS: [TeamViewKey, string][] = [
  ['all', 'Team members'],
  ['look', 'Needs attention'],
  ['working', 'Checked in now'],
  ['away', 'Away today'],
]

const MAIN_VIEWS: [TeamViewKey, string][] = [
  ['all', 'Everyone else'],
  ['look', 'Needs a look'],
  ['working', 'Checked in now'],
  ['away', 'Away today'],
]

export const teamViews = (reference: boolean): [TeamViewKey, string][] => (reference ? TEAM_VIEWS : MAIN_VIEWS)

export const VIEW_NOTES: Record<TeamViewKey, string> = { all: 'Excludes you', look: 'Review workload', working: 'Currently checked in', away: 'On leave or off shift' }

export const viewOf = (key: string | undefined): TeamViewKey => TEAM_VIEWS.find(([k]) => k === key)?.[0] ?? 'all'

export interface DeskRow {
  id: string
  personId?: string
  name: string
  dept: string
  state: [label: string, kind: ChipKind]
  look: boolean
  working: boolean
  away: boolean
  on?: { number: string; line: string; sub: string }
  idle?: string
  checkpoint?: { at: string; rel: string; late: boolean }
  today?: { todo: number; done: number; behind: number; carried?: number }
}

const since = (at: string | null | undefined, now: Date): string => (at ? ` ${spanText(now.getTime() - new Date(at).getTime())}` : '')

export function teamState(p: DeskPerson, now: Date): [string, ChipKind] {
  if (overCheckpoint(p, now)) return ['Past checkpoint', 'd']
  if (p.state === 'working') return [`Working${since(p.working?.since, now)}`, 'v']
  if (p.state === 'idle') return [`Idle${since(p.last_action_at, now)}`, 'r']
  if (p.state === 'off') return ['Not checked in', 'n']
  return [deskWords(p.state), 'n']
}

const gap = (at: Date, now: Date, late: boolean): string => {
  const span = spanText(Math.abs(now.getTime() - at.getTime()))
  return late ? `${span} past` : `in ${span}`
}

const serverClock = (at: string, now: Date): string => {
  const day = istDay(new Date(at))
  return day === istDay(now) ? istClock(at) : `${dayLabel(day)} ${istClock(at)}`
}

const rank = (r: DeskRow): number => (r.look ? 0 : r.working ? 1 : r.away ? 3 : 2)

const inDeskOrder = (rows: DeskRow[]): DeskRow[] => rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))

export function serverDesk(people: readonly DeskPerson[], names: ReadonlyMap<string, string>, now: Date): DeskRow[] {
  return inDeskOrder(
    people.map((p) => {
      const w = p.working
      const late = overCheckpoint(p, now)
      return {
        id: p.account_id,
        name: p.name,
        dept: p.department_ids.flatMap((d) => names.get(d) ?? []).join(', '),
        state: teamState(p, now),
        look: needsALook(p, now),
        working: p.state === 'working' || p.state === 'idle' || p.state === 'waiting',
        away: p.state === 'off' || p.state === 'leave',
        ...(w
          ? { on: { number: w.number, line: `${w.number} · ${stageLabel(w.stage)}`, sub: w.address } }
          : { idle: p.last_action ? `Last: ${p.last_action}${p.last_action_at ? `, at ${istClock(p.last_action_at)} ${zoneLabel()}` : ''}` : 'Nothing yet today' }),
        ...(w?.checkpoint_at ? { checkpoint: { at: serverClock(w.checkpoint_at, now), rel: gap(new Date(w.checkpoint_at), now, late), late } } : {}),
        today: { todo: p.to_do, done: p.finished_today, behind: p.behind },
      }
    }),
  )
}

export function seedDesk(people: readonly Person[], loads: Readonly<Record<string, DayLoad>>, now: Date, markOf: (id: string) => DayMark | null = () => null): DeskRow[] {
  const look = seedLook(people, loads, now)
  return inDeskOrder(
    people.map((p) => {
      const load = loads[p.id]
      const presence = presenceOf(p, now, markOf(p.id))
      const inn = isAvailable(presence)
      const here = isCheckedIn(presence)
      const plan = deskPlan(load)
      const next = plan.head
      const todo = load?.onDesk ?? 0
      const state: [string, ChipKind] = !inn
        ? [PRESENCE[presence], 'n']
        : look.has(p.id)
          ? plan.late
            ? ['Past checkpoint', 'd']
            : ['Nothing on the desk', 'r']
          : here
            ? todo
              ? ['Working', 'v']
              : [deskWords('done'), 'n']
            : presence === 'due'
              ? [startsAt(p), 'n']
              : [PRESENCE[presence], 'n']
      return {
        id: p.id,
        personId: p.id,
        name: p.n,
        dept: p.dep.map((d) => stageName(d)).join(', '),
        state,
        look: look.has(p.id),
        working: here,
        away: !inn,
        ...(next && inn
          ? { on: { number: next.o.id, line: `Next: ${next.o.id}`, sub: `${stageName(next.stage)} · ${addressOf(next.o)}` } }
          : {}),
        ...(plan.at && inn ? { checkpoint: { at: iso(plan.at) === iso(now) ? fmtTime(plan.at) : `${fmtDate(plan.at)} ${fmtTime(plan.at)}`, rel: gap(plan.at, now, plan.late), late: plan.late } } : {}),
        ...(inn ? { today: { todo: stillToDo(load), done: load?.done ?? 0, behind: plan.behind, carried: load?.carried ?? 0 } } : {}),
      }
    }),
  )
}

export const checkedDepts = (me: Person, depts: readonly Dept[]): Dept[] =>
  depts.filter((d) => depts.some((q) => q.qc && q.pair === d.n && me.dep.includes(q.n)))

export function deskFor(me: Person, staff: readonly Person[], depts: readonly Dept[]): Person[] {
  const active = staff.filter((p) => p.active !== false && p.dep.length > 0 && p.id !== me.id)
  if (can(me, 'assign') || can(me, 'all')) return active
  const checked = checkedDepts(me, depts).map((d) => d.n)
  return active.filter((p) => p.dep.some((d) => checked.includes(d)))
}

export const deskCounts = (rows: readonly DeskRow[]) => ({
  all: rows.length,
  look: rows.filter((r) => r.look).length,
  working: rows.filter((r) => r.working).length,
  away: rows.filter((r) => r.away).length,
})
