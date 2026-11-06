import { PAYMONTHS } from '@/data/hrms'
import { attendanceOf } from '@/domain/payroll/payruns'
import type { Leave, Person } from '@/data/types'

interface AbsencePattern {
  lop: number
  flags: [string, string][]
  total: number
}

function absencePattern(p: Pick<Person, 'id' | 'doj'>, leave: readonly Leave[]): AbsencePattern {
  const taken = leave.filter((l) => l.who === p.id && l.st === 'approved')
  const lop = PAYMONTHS.reduce((a, m) => a + (attendanceOf(m, p)?.lop ?? 0), 0)
  const mondays = taken.filter((l) => l.from.getDay() === 1).length
  const fridays = taken.filter((l) => l.from.getDay() === 5).length
  const single = taken.filter((l) => l.days <= 1).length

  const flags: [string, string][] = []
  if (lop >= 3) {
    flags.push([
      `${lop} unpaid days across ${PAYMONTHS.length} months`,
      'Unpaid days mean the balance ran out or a day went unrecorded. Worth knowing why before it becomes a deduction they resent.',
    ])
  }
  if (mondays >= 3) {
    flags.push([
      `${mondays} absences began on a Monday`,
      'A pattern rather than a coincidence at three. Usually says something about the weekend shift, not the person.',
    ])
  }
  if (fridays >= 3) {
    flags.push([
      `${fridays} absences began on a Friday`,
      'Same reading as Mondays: look at what Friday is like before treating it as attendance.',
    ])
  }
  if (single >= 5) {
    flags.push([
      `${single} single-day absences`,
      'Frequent short absences read differently from one long one, and are harder for a department to plan around.',
    ])
  }

  return { lop, flags, total: taken.reduce((a, l) => a + l.days, 0) }
}

export const worthAConversation = (list: readonly Person[], leave: readonly Leave[]) =>
  list
    .map((p) => ({ p, a: absencePattern(p, leave) }))
    .filter((x) => x.a.flags.length)
    .sort((x, y) => y.a.lop - x.a.lop || y.a.total - x.a.total)
