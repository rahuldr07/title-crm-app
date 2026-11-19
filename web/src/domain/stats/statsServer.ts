import type { WireDay, WireShift } from '@/domain/attendance/attendance.api'
import type { WireLeaveDay } from '@/domain/leave/leave.api'
import { istMinutes } from '@/shared/lib/ist'
import { type DayFact, type DayKind } from './personStats'

export interface ServerInputs {
  days: readonly WireDay[]
  leave: readonly WireLeaveDay[]
  shifts: readonly WireShift[]
  today: string
  holidays: Readonly<Record<string, string>>
}

const clockMins = (t: string): number => {
  const [h, m] = t.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

const kindOf = (d: WireDay): DayKind => {
  if (d.status === 'present') return 'worked'
  if (d.status === 'in_progress') return 'in'
  if (d.status === 'missing_punch') return 'missing'
  if (d.holiday) return 'holiday'
  if (d.status === 'rest') return 'rest'
  if (d.status === 'absent') return 'absent'
  return 'ahead'
}

export function serverDayFacts(i: ServerInputs): DayFact[] {
  const away = new Map<string, { name: string; weight: number }>()
  for (const l of i.leave) {
    const was = away.get(l.day)
    away.set(l.day, { name: was ? was.name : l.type_name, weight: (was?.weight ?? 0) + Number(l.weight) })
  }
  const seen = new Map<string, number>()
  for (const d of i.days) if (d.shift_id) seen.set(d.shift_id, (seen.get(d.shift_id) ?? 0) + 1)
  const common = [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  const shiftOf = (id: string | null) => i.shifts.find((s) => s.id === (id ?? common))
  return i.days.map((d): DayFact => {
    const leave = away.get(d.work_on) ?? null
    const shift = shiftOf(d.shift_id)
    const raw = kindOf(d)
    const kind: DayKind = (raw === 'absent' || raw === 'ahead') && leave && leave.weight >= 1 && d.work_on <= i.today ? 'leave' : raw
    const firstIn = d.first_in ? istMinutes(d.first_in) : null
    const lastOut = d.last_out ? istMinutes(d.last_out) : null
    const span = d.first_in && d.last_out ? Math.round((Date.parse(d.last_out) - Date.parse(d.first_in)) / 60_000) : 0
    return {
      day: d.work_on,
      kind,
      holiday: d.holiday ? (i.holidays[d.work_on] ?? 'Holiday') : null,
      firstIn,
      lastOut,
      workedMins: d.worked_minutes,
      breakMins: Math.max(0, span - d.worked_minutes),
      place: d.location,
      lateMins: d.late_minutes,
      shiftStart: shift ? clockMins(shift.starts_at) : null,
      shiftSpan: shift ? (clockMins(shift.ends_at) - clockMins(shift.starts_at) + 1440) % 1440 || 1440 : 0,
      expectedMins: shift?.duration_minutes ?? 0,
      leave: kind === 'rest' || kind === 'holiday' ? null : leave,
    }
  })
}
