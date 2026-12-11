import type { Capacity, Correction, Day, Department, LeaveRequest, Overtime, PersonQuality, Punch, Range, Role, SecurityEvent, Staff, StaffEvent, TimeWorked } from './types'

type Seed = {
  key: string
  name: string
  role: string
  dept: string[]
  code: string
  joined: string
  target: number
  late?: number[]
  today: 'in' | 'late' | 'notIn' | 'leave' | 'left' | 'home' | 'off'
  lateBy?: number
  device: string
  status?: Staff['employment_status']
  phone: string
  score: number
}

export const SEEDS: Seed[] = [
  { key: 'priya', name: 'Priya Raman', role: 'Processor', dept: ['search'], code: 'BI-1042', joined: '2024-06-03', target: 12, today: 'in', device: 'iPhone 15 · Title CRM app', phone: '+919845012345', score: 97.2, late: [3] },
  { key: 'kiran', name: 'Kiran Rao', role: 'QC', dept: ['search_qc'], code: 'BI-1017', joined: '2023-02-13', target: 20, today: 'late', lateBy: 38, device: 'Chrome on Windows', phone: '+919900112233', score: 98.6, late: [1, 6] },
  { key: 'divya', name: 'Divya Nair', role: 'Processor', dept: ['typing'], code: 'BI-1051', joined: '2024-09-16', target: 14, today: 'in', device: 'Pixel 8 · Title CRM app', phone: '+918123456789', score: 95.1 },
  { key: 'sanjay', name: 'Sanjay Kumar', role: 'Processor', dept: ['typing', 'rts'], code: 'BI-1033', joined: '2023-11-06', target: 14, today: 'home', device: 'Edge on Windows', phone: '+919731234567', score: 93.8, late: [2, 8, 12] },
  { key: 'meena', name: 'Meena Iyer', role: 'QC', dept: ['typing_qc'], code: 'BI-1024', joined: '2023-05-22', target: 20, today: 'in', device: 'Chrome on Windows', phone: '+919886543210', score: 99.1 },
  { key: 'anil', name: 'Anil Reddy', role: 'Processor', dept: ['search'], code: 'BI-1058', joined: '2025-01-20', target: 12, today: 'late', lateBy: 12, device: 'Galaxy S24 · Title CRM app', phone: '+919591234560', score: 91.4, late: [4, 9] },
  { key: 'fatima', name: 'Fatima Shaikh', role: 'Processor', dept: ['search'], code: 'BI-1063', joined: '2025-04-07', target: 12, today: 'leave', device: 'Chrome on Windows', phone: '+918050505050', score: 94.6 },
  { key: 'vikram', name: 'Vikram Singh', role: 'Processor', dept: ['typing'], code: 'BI-1029', joined: '2023-08-01', target: 14, today: 'left', device: 'Chrome on Windows', phone: '+919845098450', score: 90.2, status: 'on_notice', late: [5, 11] },
  { key: 'rohit', name: 'Rohit Das', role: 'Processor', dept: ['search'], code: 'BI-1066', joined: '2025-06-02', target: 12, today: 'notIn', device: 'Chrome on Windows', phone: '+917022334455', score: 92.7, late: [7] },
  { key: 'arjun', name: 'Arjun Mehta', role: 'Team lead', dept: ['search', 'search_qc'], code: 'BI-1004', joined: '2022-03-14', target: 0, today: 'in', device: 'iPhone 14 · Title CRM app', phone: '+919980011223', score: 0 },
  { key: 'lakshmi', name: 'Lakshmi Menon', role: 'HR', dept: [], code: 'BI-1008', joined: '2022-07-18', target: 0, today: 'in', device: 'Chrome on Mac', phone: '+919449012345', score: 0 },
  { key: 'rahul', name: 'Rahul Verma', role: 'Admin', dept: [], code: 'BI-1001', joined: '2021-11-01', target: 0, today: 'off', device: 'Chrome on Mac', phone: '+919845000001', score: 0 },
]

export const accountOf = (key: string) => `acc-${key}`
export const staffOf = (key: string) => `st-${key}`
export const seedByStaff = (id: string) => SEEDS.find((s) => staffOf(s.key) === id)
export const seedByAccount = (id: string) => SEEDS.find((s) => accountOf(s.key) === id)

export const DEPARTMENTS: Department[] = [
  ['search', 'Search', 'S', 1],
  ['search_qc', 'Search QC', 'SQC', 2],
  ['typing', 'Typing', 'T', 3],
  ['typing_qc', 'Typing QC', 'TQC', 4],
  ['rts', 'Delivery', 'RTS', 5],
].map(([code, name, short, pos]) => ({
  id: `d-${code}`,
  code: String(code),
  name: String(name),
  short_code: String(short),
  pipeline_position: Number(pos),
  qc_of_department_id: String(code).endsWith('_qc') ? `d-${String(code).replace('_qc', '')}` : null,
  is_auto_assigned: true,
  is_builtin: true,
  description: null,
  people: SEEDS.filter((s) => s.dept.includes(String(code))).length,
}))

const SHIFT_HOURS = 9
const MIN = 60_000
const DAY = 24 * 60 * MIN

const shiftStartToday = () => {
  const d = new Date(Date.now() - 6.5 * 3600_000)
  d.setMinutes(d.getMinutes() < 30 ? 0 : 30, 0, 0)
  return d.getTime()
}

const iso = (t: number) => new Date(t).toISOString()
const dateOf = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const jitter = (seed: number) => {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

const hash = (s: string) => [...s].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 7) % 10007

export type RosterDay = Day & { name: string; account: string }

function dayFor(s: Seed, back: number): RosterDay {
  const start = shiftStartToday() - back * DAY
  const work_on = dateOf(start)
  const weekday = new Date(start).getDay()
  const base = {
    staff_member_id: staffOf(s.key),
    work_on,
    shift_id: 'shift-day',
    shift_name: 'Day shift',
    first_in: null,
    last_out: null,
    worked_minutes: 0,
    late_minutes: 0,
    overtime_minutes: 0,
    missing: null,
    flagged: false,
    holiday: false,
    location: null,
    name: s.name,
    account: accountOf(s.key),
  } satisfies Omit<RosterDay, 'status'>
  if (weekday === 0 || weekday === 6) return { ...base, status: 'rest', shift_id: null, shift_name: null }
  const r = jitter(hash(s.key) + back)
  if (back === 0) {
    const now = Date.now()
    if (s.today === 'off' || s.today === 'notIn') return { ...base, status: 'upcoming' }
    if (s.today === 'leave') return { ...base, status: 'absent' }
    const late = s.today === 'late' ? (s.lateBy ?? 15) : 0
    const inAt = start + (late ? late * MIN : (-8 + Math.round(r * 9)) * MIN)
    const outAt = s.today === 'left' ? inAt + 4.2 * 3600_000 : null
    return {
      ...base,
      status: outAt ? 'present' : 'in_progress',
      first_in: iso(inAt),
      last_out: outAt ? iso(outAt) : null,
      worked_minutes: Math.round(((outAt ?? now) - inAt) / MIN) - (outAt ? 0 : 0),
      late_minutes: late,
      location: s.today === 'home' ? 'home' : 'office',
    }
  }
  if (s.key === 'fatima' && back === 9) return { ...base, status: 'absent' }
  const late = s.late?.includes(back) ? 10 + Math.round(r * 35) : 0
  const inAt = start + (late ? late * MIN : (-12 + Math.round(r * 11)) * MIN)
  const missed = s.key === 'kiran' && back === 1
  const outAt = start + SHIFT_HOURS * 3600_000 + Math.round((r - 0.3) * 50) * MIN
  const worked = Math.round((outAt - inAt) / MIN)
  return {
    ...base,
    status: missed ? 'missing_punch' : 'present',
    first_in: iso(inAt),
    last_out: missed ? null : iso(outAt),
    worked_minutes: missed ? 0 : worked,
    late_minutes: late,
    overtime_minutes: Math.max(0, worked - SHIFT_HOURS * 60),
    missing: missed ? 'out' : null,
    location: s.key === 'sanjay' && back % 3 === 0 ? 'home' : 'office',
  }
}

const backsIn = (range: Range) => {
  const start = shiftStartToday()
  const out: number[] = []
  for (let b = 0; b < 62; b++) {
    const d = dateOf(start - b * DAY)
    if (d >= range.first && d <= range.last) out.push(b)
  }
  return out
}

const pick = (staffId?: string) => (staffId ? SEEDS.filter((s) => staffOf(s.key) === staffId) : SEEDS)

export function daysIn(range: Range, staffId?: string): RosterDay[] {
  const backs = backsIn(range)
  return pick(staffId).flatMap((s) => backs.map((b) => dayFor(s, b)))
}

export function punchesIn(range: Range, staffId?: string): Punch[] {
  return daysIn(range, staffId).flatMap((d) => {
    const out: Punch[] = []
    const site = d.location === 'office' ? 'site-office' : null
    if (d.first_in)
      out.push({ id: `p-${d.staff_member_id}-${d.work_on}-in`, staff_member_id: d.staff_member_id, direction: 'in', punched_at: d.first_in, work_on: d.work_on, source: d.location === 'home' ? 'web' : 'mobile', site_id: site, flag_reason: null, located: true })
    if (d.last_out)
      out.push({ id: `p-${d.staff_member_id}-${d.work_on}-out`, staff_member_id: d.staff_member_id, direction: 'out', punched_at: d.last_out, work_on: d.work_on, source: d.location === 'home' ? 'web' : 'mobile', site_id: site, flag_reason: null, located: true })
    return out
  })
}

export function signInsFor(accountId?: string): SecurityEvent[] {
  const range = { first: dateOf(shiftStartToday() - 30 * DAY), last: dateOf(shiftStartToday()) }
  const seeds = accountId ? SEEDS.filter((s) => accountOf(s.key) === accountId) : SEEDS
  const events: SecurityEvent[] = []
  for (const s of seeds) {
    for (const d of daysIn(range, staffOf(s.key))) {
      const inAt = d.first_in ? Date.parse(d.first_in) - 3 * MIN : null
      const ev = (kind: string, at: number, suffix: string): SecurityEvent => ({
        id: `se-${s.key}-${d.work_on}-${suffix}`,
        kind,
        account_id: accountOf(s.key),
        account_email: `${s.key}@borassusinfotech.com`,
        account_name: s.name,
        detail: {},
        ip_address: d.location === 'home' ? '49.207.12.84' : '103.21.58.140',
        device: s.device,
        session_id: `ses-${s.key}-${d.work_on}`,
        request_id: null,
        at: iso(at),
      })
      if (inAt) events.push(ev('session.issued', inAt, 'in'))
      if (d.last_out) events.push(ev('session.revoked', Date.parse(d.last_out) + 2 * MIN, 'out'))
    }
  }
  return events.sort((a, b) => b.at.localeCompare(a.at))
}

const STAGE_OF: Record<string, TimeWorked['stage']> = { search: 'search', search_qc: 'search_qc', typing: 'typing', typing_qc: 'typing_qc', rts: 'rts' }

export function timeWorkedIn(range: Range, personId?: string): TimeWorked[] {
  const seeds = (personId ? SEEDS.filter((s) => accountOf(s.key) === personId) : SEEDS).filter((s) => s.target > 0)
  return seeds.flatMap((s) => {
    const days = daysIn(range, staffOf(s.key)).filter((d) => d.first_in)
    return s.dept.map((dep, i) => {
      const share = s.dept.length > 1 ? (i === 0 ? 0.7 : 0.3) : 1
      const orders = days.reduce((n, d, k) => n + Math.round(s.target * share * (d.last_out ? 0.82 + jitter(hash(s.key) + k) * 0.3 : 0.5)), 0)
      return { person_id: accountOf(s.key), stage: STAGE_OF[dep] ?? 'search', seconds: Math.round(orders * (dep.endsWith('qc') ? 14 : 31) * 60), spans: orders + 3, orders }
    })
  })
}

export function qualityIn(range: Range, personId?: string): PersonQuality[] {
  const seeds = (personId ? SEEDS.filter((s) => accountOf(s.key) === personId) : SEEDS).filter((s) => s.score > 0)
  return seeds.map((s) => {
    const count = timeWorkedIn(range, accountOf(s.key)).reduce((n, t) => n + t.orders, 0)
    const defects = Math.round(count * (100 - s.score) / 100 * 0.6)
    return {
      person_id: accountOf(s.key),
      count,
      accuracy: (s.score + 0.4).toFixed(1),
      completeness: (s.score - 0.8).toFixed(1),
      format: Math.min(100, s.score + 1.1).toFixed(1),
      overall: s.score.toFixed(1),
      score: s.score.toFixed(1),
      defects,
      defect_rate: count ? ((defects / count) * 100).toFixed(1) : null,
    }
  })
}

const staffRow = (s: Seed): Staff => ({
  id: staffOf(s.key),
  full_name: s.name,
  work_email: `${s.key}@borassusinfotech.com`,
  employee_code: s.code,
  employment_status: s.status ?? 'active',
  origin: 'added',
  account_id: accountOf(s.key),
  account_status: 'active',
  role_id: `role-${s.role.toLowerCase().replace(/\s+/g, '-')}`,
  department_ids: s.dept.map((d) => `d-${d}`),
  phone_e164: s.phone,
  personal_email: null,
  address_note: null,
  emergency_contact_name: null,
  emergency_contact_relation: null,
  emergency_contact_phone_e164: null,
  born_on: null,
  joined_on: s.joined,
  left_on: s.status === 'on_notice' ? dateOf(shiftStartToday() + 21 * DAY) : null,
  leaving_reason_note: s.status === 'on_notice' ? 'Moving to Hyderabad' : null,
  daily_target_count: s.target,
  cleanup_requested_at: null,
  cleanup_done_at: null,
  created_at: `${s.joined}T04:30:00Z`,
})

export const roleOfStaff = (st: Staff) => SEEDS.find((s) => staffOf(s.key) === st.id)?.role ?? 'Staff'

export const roleList = (): Role[] =>
  [...new Set(SEEDS.map((s) => s.role))].map((name) => ({
    id: `role-${name.toLowerCase().replace(/\s+/g, '-')}`,
    name,
    members: SEEDS.filter((s) => s.role === name).length,
  }))

export const staffList = (): Staff[] => SEEDS.map(staffRow)

export function historyOf(staffId: string): StaffEvent[] {
  const s = seedByStaff(staffId)
  if (!s) return []
  const t = Date.parse(`${s.joined}T05:00:00Z`)
  const list: StaffEvent[] = [
    { id: `h-${s.key}-1`, kind: 'created', actor_id: accountOf('lakshmi'), data: {}, occurred_at: iso(t - 3 * DAY) },
    { id: `h-${s.key}-2`, kind: 'invited', actor_id: accountOf('lakshmi'), data: {}, occurred_at: iso(t - 2 * DAY) },
    { id: `h-${s.key}-3`, kind: 'role_changed', actor_id: accountOf('rahul'), data: { role: s.role }, occurred_at: iso(t + 40 * DAY) },
  ]
  if (s.status === 'on_notice') list.push({ id: `h-${s.key}-4`, kind: 'on_notice', actor_id: accountOf('lakshmi'), data: {}, occurred_at: iso(shiftStartToday() - 9 * DAY) })
  return list.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
}

export function capacityNow(load: (name: string) => number): Capacity {
  return {
    day: dateOf(shiftStartToday()),
    people: SEEDS.filter((s) => s.target > 0).map((s) => {
      const l = load(s.name)
      const away = s.today === 'leave' ? ('leave' as const) : null
      return { staff_member_id: staffOf(s.key), account_id: accountOf(s.key), name: s.name, departments: s.dept.map((d) => DEPARTMENTS.find((x) => x.code === d)?.name ?? d), target: s.target, load: l, room: Math.max(0, s.target - l), available: !away && s.today !== 'notIn', away }
    }),
  }
}

const later = (days: number) => dateOf(shiftStartToday() + days * DAY)

let leave: LeaveRequest[] = [
  ['lr1', 'divya', 'Casual leave', later(5), later(6), 2, 'Cousin’s wedding in Kochi', 'waiting', 30],
  ['lr2', 'anil', 'Sick leave', later(0), later(0), 0.5, 'Fever, seeing a doctor in the afternoon', 'waiting', 2],
  ['lr3', 'vikram', 'Earned leave', later(9), later(11), 3, 'Moving house before my last day', 'waiting', 50],
  ['lr4', 'fatima', 'Casual leave', later(0), later(0), 1, 'Family function', 'approved', 120],
  ['lr5', 'kiran', 'Sick leave', later(-12), later(-12), 1, 'Migraine', 'approved', 300],
].map(([id, key, type, from, to, days, reason, status, hoursAgo]) => ({
  id: String(id),
  staff_member_id: staffOf(String(key)),
  full_name: seedByStaff(staffOf(String(key)))?.name ?? '',
  leave_type_id: String(type),
  type_name: String(type),
  starts_on: String(from),
  ends_on: String(to),
  half_day: days === 0.5 ? 'second' : null,
  days: String(days),
  unpaid_days: null,
  reason: String(reason),
  cover_reason: null,
  document_ref: null,
  short_notice: Number(hoursAgo) < 24,
  status: status as LeaveRequest['status'],
  decided_at: status === 'waiting' ? null : iso(Date.now() - Number(hoursAgo) * 3600_000 + 3600_000),
  decided_by_id: status === 'waiting' ? null : accountOf('arjun'),
  decision_note: null,
  cancelled_at: null,
  created_at: iso(Date.now() - Number(hoursAgo) * 3600_000),
  can_decide: status === 'waiting',
  can_cancel: false,
}))

let corrections: Correction[] = [
  {
    id: 'c1',
    staff_member_id: staffOf('kiran'),
    full_name: 'Kiran Rao',
    work_on: later(-1),
    kind: 'missed_out',
    claimed_in_at: null,
    claimed_out_at: iso(shiftStartToday() - DAY + 9.1 * 3600_000),
    location: 'office',
    reason: 'Phone battery died before I punched out.',
    decision: null,
    decided_at: null,
    decided_by_id: null,
    decision_note: null,
    created_at: iso(Date.now() - 5 * 3600_000),
    can_decide: true,
  },
]

let overtime: Overtime[] = [
  {
    id: 'ot1',
    staff_member_id: staffOf('meena'),
    full_name: 'Meena Iyer',
    work_on: later(-2),
    minutes: 75,
    computed_minutes: 72,
    reason: 'Stayed to clear the rush orders for Dixon & Lasseter.',
    decision: null,
    decided_at: null,
    decided_by_id: null,
    decision_note: null,
    created_at: iso(Date.now() - 26 * 3600_000),
    can_decide: true,
  },
]

export const leaveList = (pending: boolean) => (pending ? leave.filter((l) => l.status === 'waiting') : leave)
export const correctionList = (pending: boolean) => (pending ? corrections.filter((c) => !c.decision) : corrections)
export const overtimeList = (pending: boolean) => (pending ? overtime.filter((o) => !o.decision) : overtime)

export function decideLeave(id: string, decision: 'approved' | 'declined', note: string | null, by: string) {
  leave = leave.map((l) => (l.id === id ? { ...l, status: decision, decided_at: new Date().toISOString(), decided_by_id: by, decision_note: note, can_decide: false } : l))
}

export function decideCorrection(id: string, decision: 'approved' | 'refused', note: string | null, by: string) {
  corrections = corrections.map((c) => (c.id === id ? { ...c, decision, decided_at: new Date().toISOString(), decided_by_id: by, decision_note: note, can_decide: false } : c))
}

export function decideOvertime(id: string, decision: 'approved' | 'refused', note: string | null, by: string) {
  overtime = overtime.map((c) => (c.id === id ? { ...c, decision, decided_at: new Date().toISOString(), decided_by_id: by, decision_note: note, can_decide: false } : c))
}
