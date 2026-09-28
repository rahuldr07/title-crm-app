import type { Attendance, LateMark, Person, Punch } from '@/data/types'
import { parseUsDate } from '@/shared/lib/format'

const NONE = { present: 0, lop: 0, paidLeave: 0, working: 0 }

export const monthRows = (list: readonly Person[], days: Attendance[string]) =>
  list.map((p) => {
    const x = days[p.id] ?? NONE
    return { p, x, pct: x.working ? Math.round((x.present / x.working) * 100) : 0 }
  })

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
