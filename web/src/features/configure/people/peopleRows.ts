import type { ChipKind, Person } from '@/data/types'
import { AVAIL } from '@/data/people'
import { roleName } from '@/domain/auth/permissions'
import { stageName } from '@/domain/company/naming'
import { availOn } from '@/domain/leave/leave'
import { currentLedger } from '@/domain/attendance/timeclock'
import { shiftOf } from '@/domain/attendance/workingDay'
import { lifecycleOf } from '@/domain/people/lifecycle'
import { statusText } from '@/domain/people/staff.map'
import { loadOf, type DayLoad } from '@/domain/orders/dayLoad'
import { labelOf } from '@/shared/lib/format'

export type PeopleView = 'active' | 'in' | 'away' | 'disabled' | 'all'

type DayLoads = Readonly<Record<string, DayLoad>>

type State = 'in' | 'break' | 'off' | undefined

export interface PeopleRow {
  id: string
  name: string
  sub: string
  dept: string
  role: string
  shift: string
  state: State
  stateWord: string
  load: string | null
  disabled: boolean
}

export const PEOPLE_VIEWS: readonly (readonly [PeopleView, string])[] = [
  ['active', 'Active'],
  ['in', 'In now'],
  ['away', 'Away today'],
  ['disabled', 'Disabled'],
  ['all', 'All'],
]

export const SERVER_VIEWS: readonly PeopleView[] = ['active', 'disabled', 'all']

export const viewOf = (asked: string | undefined): PeopleView => PEOPLE_VIEWS.find(([k]) => k === asked)?.[0] ?? 'active'

const STATE_WORD: Record<'in' | 'break' | 'off', string> = { in: 'Checked in', break: 'On a break', off: 'Checked out' }

const stateOf = (p: Person, ledger: ReturnType<typeof currentLedger>): State => {
  const m = ledger.marks[p.id]
  if (!m?.in) return undefined
  if (m.out) return 'off'
  return m.breakIn && !m.breakOut ? 'break' : 'in'
}

function seedRow(p: Person, at: Date, ledger: ReturnType<typeof currentLedger>): Pick<PeopleRow, 'state' | 'stateWord' | 'disabled'> {
  if (p.active === false) return { state: undefined, stateWord: 'Disabled', disabled: true }
  const state = stateOf(p, ledger)
  return { state, stateWord: state ? STATE_WORD[state] : labelOf(AVAIL, availOn(p, at))[0], disabled: false }
}

const AWAY = new Set(['leave', 'shift'].map((k) => labelOf(AVAIL, k)[0]))

export function peopleRows(staff: readonly Person[], at: Date, loads: DayLoads, ledger: ReturnType<typeof currentLedger> = currentLedger()): PeopleRow[] {
  return staff.map((p) => {
    const sh = shiftOf(p)
    return {
      id: p.id,
      name: p.n,
      sub: [p.srv?.code, p.e].filter(Boolean).join(' · '),
      dept: p.dep.map((d) => stageName(d)).join(', ') || '—',
      role: roleName(p.r),
      shift: p.srv ? (p.shift ? sh.n : '—') : `${sh.n} · ${sh.from}–${sh.to}`,
      load: p.cap ? `${loadOf(loads, p.id)} of ${p.cap}` : null,
      ...(p.srv ? { state: undefined, stateWord: statusText(p), disabled: lifecycleOf(p) === 'left' } : seedRow(p, at, ledger)),
    }
  })
}

export function inPeopleView(row: PeopleRow, view: PeopleView): boolean {
  if (view === 'all') return true
  if (view === 'disabled') return row.disabled
  if (row.disabled) return false
  if (view === 'in') return row.state === 'in' || row.state === 'break'
  if (view === 'away') return AWAY.has(row.stateWord)
  return true
}

export const stateChip = (row: PeopleRow): ChipKind =>
  row.disabled ? 'n' : row.state === 'in' ? 'v' : row.state === 'break' ? 'r' : row.stateWord === 'On notice' ? 'r' : row.stateWord === 'Available' || row.stateWord === 'Active' ? 'v' : 'n'

export const peopleCsv = (rows: readonly PeopleRow[]): (string | number)[][] => [
  ['Name', 'Email or code', 'Department', 'Role', 'Shift (IST)', 'Today', 'Load'],
  ...rows.map((r) => [r.name, r.sub, r.dept, r.role, r.shift, r.stateWord, r.load ?? '']),
]
