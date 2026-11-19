import type { Person } from '@/data/types'
import { monthSoFar } from '@/domain/attendance/month'
import { currentLedger } from '@/domain/attendance/timeclock'
import { currentTimeRules } from '@/domain/attendance/timeRules'
import { ist } from '@/domain/attendance/workingDay'
import { minutesText } from '@/domain/attendance/attendance.map'
import type { WireDay, WireOvertime } from '@/domain/attendance/attendance.api'
import type { WireBalances, WireRequest } from '@/domain/leave/leave.api'
import { leaveBalance } from '@/domain/leave/balance'
import { currentLeaveTypes } from '@/domain/leave/leaveStore'
import { currentOvertime } from '@/domain/payroll/overtime'
import { addDays, dayDate, istClock, zoneLabel } from '@/shared/lib/ist'
import { fmtDate, iso, parseUsDate, r2 } from '@/shared/lib/format'

export interface PersonTime {
  figures: { title: string; value: string; detail?: string }[]
  week: { day: string; line: string; flag?: string }[]
  leaveLeft: [type: string, left: string][] | null
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const daysText = (n: number) => `${r2(n)} day${n === 1 ? '' : 's'}`

const overtimeText = (mins: number) => (mins ? minutesText(mins) : 'None')

const sameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()

const late = (n: number, grace: number) => ({ title: 'Late marks this month', value: String(n), detail: `Counted after the ${grace} min grace` })

export function seedPersonTime(person: Person, at: Date): PersonTime {
  const row = monthSoFar(person, at)
  const ledger = currentLedger()
  const marks = ledger.late.filter((x) => x.who === person.id && !x.waived && sameMonth(x.d, at))
  const ot = currentOvertime().filter((o) => o.who === person.id && o.st === 'approved' && sameMonth(parseUsDate(o.d), at))
  const balance = leaveBalance(person.id)
  const taken = Object.values(balance).reduce((a, b) => a + b.taken, 0)
  const monday = new Date(at.getFullYear(), at.getMonth(), at.getDate() - ((at.getDay() + 6) % 7))
  const week = Array.from({ length: (at.getDay() + 6) % 7 + 1 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)).flatMap((d) => {
    const punches = ledger.punches.filter((p) => p.who === person.id && iso(parseUsDate(p.d)) === iso(d))
    const first = punches.filter((p) => p.kind === 'in').map((p) => p.t).sort()[0]
    const last = punches.filter((p) => p.kind === 'out').map((p) => p.t).sort().at(-1)
    const mark = ledger.late.find((x) => x.who === person.id && iso(x.d) === iso(d))
    const inAt = first ?? mark?.at
    if (!inAt) return []
    const line = last ? `${inAt} to ${ist(last)}` : iso(d) === iso(at) ? `${ist(inAt)}, still in` : ist(inAt)
    return [{ day: `${DAY_NAMES[d.getDay()] ?? ''} ${fmtDate(d)}`, line, ...(mark ? { flag: `${mark.mins} min late` } : {}) }]
  })
  const counted = currentLeaveTypes().filter((t) => t.annual > 0 || t.k === 'co')
  return {
    figures: [
      { title: 'Days worked this month', value: `${row.present} of ${row.working}`, detail: row.lop ? `${daysText(row.lop)} unpaid` : 'No unpaid days' },
      late(marks.length, currentTimeRules().lateGraceMins),
      { title: 'Overtime approved this month', value: overtimeText(ot.reduce((a, o) => a + o.mins, 0)) },
      { title: 'Leave taken this year', value: daysText(taken) },
    ],
    week,
    leaveLeft: counted.map((t) => [t.n, daysText(balance[t.k]?.left ?? 0)]),
  }
}

export interface ServerTimeFacts {
  days: readonly WireDay[]
  lates: number
  grace: number | null
  overtime: readonly WireOvertime[]
  balances: WireBalances | null
  requests: readonly WireRequest[]
  today: string
}

export function serverPersonTime(personId: string, f: ServerTimeFacts): PersonTime {
  const month = f.today.slice(0, 7)
  const inMonth = f.days.filter((d) => d.work_on.startsWith(month))
  const worked = inMonth.filter((d) => d.status === 'present' || d.status === 'in_progress').length
  const rostered = inMonth.filter((d) => d.status !== 'rest' && d.status !== 'upcoming').length
  const absent = inMonth.filter((d) => d.status === 'absent').length
  const ot = f.overtime.filter((o) => o.staff_member_id === personId && o.decision === 'approved' && o.work_on.startsWith(month))
  const own = f.balances?.staff_member_id === personId ? f.balances : null
  const year = f.today.slice(0, 4)
  const taken = own
    ? own.balances.reduce((a, b) => a + Number(b.taken), 0)
    : f.requests.filter((r) => r.staff_member_id === personId && r.status === 'approved' && r.starts_on.startsWith(year)).reduce((a, r) => a + Number(r.days), 0)
  const monday = addDays(f.today, -((dayDate(f.today).getDay() + 6) % 7))
  const zone = zoneLabel()
  const week = f.days
    .filter((d) => d.work_on >= monday && d.work_on <= f.today && d.first_in)
    .map((d) => ({
      day: `${DAY_NAMES[dayDate(d.work_on).getDay()] ?? ''} ${fmtDate(dayDate(d.work_on))}`,
      line: d.last_out ? `${istClock(d.first_in ?? '')} to ${istClock(d.last_out)} ${zone}` : d.status === 'in_progress' ? `${istClock(d.first_in ?? '')} ${zone}, still in` : `${istClock(d.first_in ?? '')} ${zone}, no check-out`,
      ...(d.late_minutes ? { flag: `${d.late_minutes} min late` } : {}),
    }))
  return {
    figures: [
      { title: 'Days worked this month', value: `${worked} of ${rostered}`, detail: absent ? `${daysText(absent)} absent` : 'No absences' },
      f.grace === null ? { title: 'Late marks this month', value: String(f.lates) } : late(f.lates, f.grace),
      { title: 'Overtime approved this month', value: overtimeText(ot.reduce((a, o) => a + o.minutes, 0)) },
      { title: 'Leave taken this year', value: daysText(r2(taken)) },
    ],
    week,
    leaveLeft: own ? own.balances.map((b) => [b.name, daysText(r2(Number(b.left)))]) : null,
  }
}
