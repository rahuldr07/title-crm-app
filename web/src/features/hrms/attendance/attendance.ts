import type { LateMark, Person, Punch, RunState } from '@/data/types'
import { attendanceOf } from '@/domain/payroll/payruns'
import { parseUsDate } from '@/shared/lib/format'

const NONE = { present: 0, lop: 0, paidLeave: 0, working: 0, days: 0 }

export const monthRows = (list: readonly Person[], month: string) =>
  list.map((p) => {
    const x = attendanceOf(month, p) ?? NONE
    return { p, x, pct: x.working ? Math.round((x.present / x.working) * 100) : 0 }
  })

export const monthNote = (month: string, state: RunState): string =>
  state === 'draft'
    ? `Built from approved leave, recorded absences and approved corrections: the figures the ${month} payroll run reads. A leave or correction decision moves them until payroll locks the month. Leave is counted in working days, so a Sunday inside a request is a rest day.`
    : state === 'locked'
      ? `${month} payroll has locked these figures. A leave or correction decided since does not change them.`
      : `${month} payroll was approved with these figures. A leave or correction decided since does not change a closed month.`

export const punchRows = (punches: readonly Punch[]) =>
  punches.map((l, i) => ({ l, id: `${l.who}-${l.t}-${i}`, day: +parseUsDate(l.d) }))

export const lateByPerson = (list: readonly Person[], open: readonly LateMark[]) =>
  list
    .map((p) => {
      const mine = open.filter((x) => x.who === p.id)
      return {
        p,
        n: mine.length,
        mins: mine.reduce((a, x) => a + x.mins, 0),
        worst: mine.reduce((a, x) => Math.max(a, x.mins), 0),
        last: mine[0] ?? null,
      }
    })
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n)
