import { HOLIDAYS } from '@/data/people'
import { currentStaff } from '@/domain/people/roster'
import { currentTimeRules } from './timeRules'
import { now } from '@/shared/lib/clock'
import { iso, midnight, pad, parseUsDate, usDate } from '@/shared/lib/format'
import { currentLeave } from '@/domain/leave/leaveStore'
import { ABSENCES } from '@/data/absences'
import type { Place } from './place'
import { mins, shiftByKey } from './workingDay'
import type { LateMark, Person, Regularisation } from '@/data/types'

const seeded = (seed: number) => {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const dAgo = (n: number) => {
  const d = now()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n)
}

const rostered = () => currentStaff().filter((p) => p.dep.length && p.active !== false)

const WAS = [
  'No check-out recorded',
  'Checked in at 10:40 IST',
  'No punch at all',
  'Checked out at 13:10 IST',
] as const
const ASK = [
  'Worked 09:30 to 18:30 IST',
  'Was at the sub-registrar office',
  'App would not open',
  'Power cut, worked on mobile',
] as const

export function makeRegularisations(): Regularisation[] {
  const r = seeded(20260307)
  const out: Regularisation[] = []
  let id = 7100
  rostered()
    .slice(0, 9)
    .forEach((p) => {
      if (r() < 0.55) return
      out.push({
        id: `R${id++}`,
        who: p.id,
        d: dAgo(1 + Math.floor(r() * 12)),
        was: WAS[Math.floor(r() * WAS.length)] ?? WAS[0],
        ask: ASK[Math.floor(r() * ASK.length)] ?? ASK[0],
        st: 'pending',
      })
    })
  return out
}

const LATEREASONS: (string | null)[] = [
  'Power cut at home',
  'Traffic — Outer Ring Road',
  'Network down, could not punch',
  'Cab did not arrive',
  'Unwell in the morning',
  'Handover ran past midnight',
  null,
  null,
  null,
  null,
]

export function makeLateLog(): LateMark[] {
  const r = seeded(20260311)
  const out: LateMark[] = []
  const list = rostered()
  const today = now()

  for (let back = 29; back >= 0; back--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back)
    if (d.getDay() === 0) continue
    if (HOLIDAYS.some((h) => h.d === usDate(d) && !h.opt)) continue

    list.forEach((p) => {
      if (r() > 0.11) return
      const sh = shiftByKey(p.shift)
      const late = 3 + Math.floor(r() * 74)
      if (late <= currentTimeRules().lateGraceMins) return
      const at = mins(sh.from) + late
      out.push({
        id: `LT${out.length}`,
        who: p.id,
        d,
        shift: sh.n,
        due: sh.from,
        at: `${pad(Math.floor(at / 60) % 24)}:${pad(at % 60)}`,
        mins: late,
        why: LATEREASONS[Math.floor(r() * LATEREASONS.length)] ?? null,
        waived: false,
      })
    })
  }
  return out.sort((a, b) => b.d.getTime() - a.d.getTime())
}

const workedOn = (p: Pick<Person, 'id' | 'doj'>, d: Date): boolean => {
  const joined = p.doj ? parseUsDate(p.doj) : null
  const day = midnight(d).getTime()
  return (
    (!joined || Number.isNaN(joined.getTime()) || day >= joined.getTime()) &&
    !currentLeave().some((l) => l.who === p.id && l.st === 'approved' && midnight(l.from).getTime() <= day && midnight(l.to).getTime() >= day) &&
    !ABSENCES.some((a) => a.who === p.id && iso(a.d) === iso(d))
  )
}

export function makePlaces(): Record<string, Record<string, Place>> {
  const r = seeded(20260319)
  const out: Record<string, Record<string, Place>> = {}
  const list = rostered()
  list.forEach((p, i) => {
    if (i % 3 !== 0) return
    for (let back = 45; back >= 1; back--) {
      const d = dAgo(back)
      if (d.getDay() === 0 || HOLIDAYS.some((h) => h.d === usDate(d) && !h.opt)) continue
      if (r() < 0.25 && workedOn(p, d)) out[p.id] = { ...out[p.id], [iso(d)]: 'home' }
    }
  })
  return out
}
