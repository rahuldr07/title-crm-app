import { askOff } from '@/domain/company/asks'
import { SWAPS } from '@/data/attendance'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { now } from '@/shared/lib/clock'
import { currentDateFormat, fmtDate, iso, parseDate, toIst, usDate } from '@/shared/lib/format'
import { nextId } from '@/shared/lib/ids'
import { OWN_REQUEST, decidesOwn, refusal, type Actor } from '@/domain/auth/permissions'
import { personById } from '@/domain/people/roster'
import { makeLateLog, makePlaces, makeRegularisations } from './attendance'
import { placeName, type Place } from './place'
import { clockNow, elapsed, ist, lateBy, placeOf, shiftOf, worked, type Fix } from './workingDay'
import type { DayMark, LateMark, Person, Punch, Regularisation, Swap } from '@/data/types'

interface Ledger {
  marks: Record<string, DayMark>
  punches: Punch[]
  corrections: Regularisation[]
  swaps: Swap[]
  late: LateMark[]
  places: Record<string, Record<string, Place>>
  lastPlace: Record<string, Place>
}

const store = persistedStore<Ledger>('timeclock', {
  marks: {},
  punches: [],
  corrections: makeRegularisations(),
  swaps: SWAPS,
  late: makeLateLog(),
  places: makePlaces(),
  lastPlace: {},
}, { from: [SWAPS, 'places'] })

export const useLedger = (): Ledger => useStore(store)
export const currentLedger = (): Ledger => store.get()

export type Decider = Pick<Person, 'id' | 'n' | 'r'>

const ATTENDANCE_DECIDER = 'attendance.approve'

const OWN_ONLY = 'The time clock records your own day, not somebody else’s.'

const punch = (p: Punch) => (l: Ledger): Ledger => ({ ...l, punches: [p, ...l.punches] })

const setMark = (personId: string, m: DayMark) => (l: Ledger): Ledger => ({ ...l, marks: { ...l.marks, [personId]: m } })

const dayKey = (): string => iso(toIst(now()))

export const placeOnDay = (l: Ledger, who: string, day: string): Place | null => l.places[who]?.[day] ?? null

const withPlace = (who: string, day: string, place: Place, last: boolean) => (l: Ledger): Ledger => ({
  ...l,
  places: { ...l.places, [who]: { ...l.places[who], [day]: place } },
  lastPlace: last ? { ...l.lastPlace, [who]: place } : l.lastPlace,
})

export function setPlace(actor: Actor, personId: string, place: Place): string | null {
  if (actor.id !== personId) return OWN_ONLY
  if (!store.get().marks[personId]?.in) return 'Check in first'
  store.update(withPlace(personId, dayKey(), place, true))
  return null
}

export function checkIn(actor: Actor, personId: string, fix: Fix | null, err: string | null, place: Place = 'office'): string {
  if (actor.id !== personId) return OWN_ONLY
  const person = personById(personId)
  if (!person) return 'That person is not on the roster.'
  const at = clockNow()
  const sh = shiftOf(person)
  const { where, inside } = placeOf(fix, err)
  const behind = lateBy(at, sh)
  const mark: DayMark = { in: at, out: null, late: behind, shift: sh.k, where, inside, acc: fix?.acc ?? null }
  store.update((l) => {
    const next = punch({ who: personId, d: usDate(now()), t: at, kind: 'in', where, inside, acc: fix?.acc ?? null })(setMark(personId, mark)(l))
    return placeOnDay(l, personId, dayKey()) ? next : withPlace(personId, dayKey(), place, true)(next)
  })
  const from = place === 'home' ? ` · ${placeName(place)}` : ''
  return behind ? `Checked in ${behind} minutes after ${ist(sh.from)}${from}` : `Checked in${from}`
}

export function checkOut(actor: Actor, personId: string, fix: Fix | null, err: string | null): string {
  if (actor.id !== personId) return OWN_ONLY
  const m = store.get().marks[personId]
  if (!m || !m.in) return 'Check in first'
  const at = clockNow()
  const { where, inside } = placeOf(fix, err)
  const next: DayMark = { ...m, out: at, outWhere: where }
  store.update((l) =>
    punch({ who: personId, d: usDate(now()), t: at, kind: 'out', where, inside, acc: fix?.acc ?? null })(setMark(personId, next)(l)),
  )
  const total = worked(next)
  return `Checked out — ${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}m`
}

export function breakStart(actor: Actor, personId: string): string {
  if (actor.id !== personId) return OWN_ONLY
  const m = store.get().marks[personId]
  if (!m || !m.in) return 'Check in first'
  if (m.out) return 'The day is already closed'
  if (m.breakIn && !m.breakOut) return 'Already on a break'
  const next: DayMark = { ...m, breakIn: clockNow(), breakOut: null }
  store.update((l) =>
    punch({ who: personId, d: usDate(now()), t: next.breakIn ?? '', kind: 'break out', where: m.where, inside: m.inside })(
      setMark(personId, next)(l),
    ),
  )
  return 'Break started'
}

export function breakEnd(actor: Actor, personId: string): string {
  if (actor.id !== personId) return OWN_ONLY
  const m = store.get().marks[personId]
  if (!m || !m.breakIn || m.breakOut) return 'Not on a break'
  const out = clockNow()
  const next: DayMark = { ...m, breakOut: out, breakMins: (m.breakMins ?? 0) + elapsed(m.breakIn, out) }
  store.update((l) =>
    punch({ who: personId, d: usDate(now()), t: out, kind: 'break in', where: m.where, inside: m.inside })(setMark(personId, next)(l)),
  )
  return `Back — ${next.breakMins} minutes of break so far`
}

const deciderRefusal = (decider: Decider, doing: string) => refusal(decider, ATTENDANCE_DECIDER, doing)

export function decideCorrection(decider: Decider, id: string, st: 'approved' | 'rejected'): string | null {
  const r = store.get().corrections.find((x) => x.id === id)
  if (!r) return 'That correction is no longer waiting.'
  if (decidesOwn([r.who], decider.id)) return OWN_REQUEST
  const refused = deciderRefusal(decider, 'Deciding an attendance correction')
  if (refused) return refused
  if (r.st !== 'pending') return 'That correction has already been decided.'
  const sameDay = (x: LateMark) => st === 'approved' && x.who === r.who && iso(x.d) === iso(r.d)
  store.update((l) => ({
    ...(st === 'approved' && r.place ? withPlace(r.who, iso(r.d), r.place, false)(l) : l),
    corrections: l.corrections.map((x) => (x.id === id ? { ...x, st } : x)),
    late: l.late.map((x) => (sameDay(x) ? { ...x, waived: true, why: `Corrected: ${r.ask}` } : x)),
  }))
  return null
}

export function decideSwap(decider: Decider, id: string, st: 'approved' | 'rejected'): string | null {
  const x = store.get().swaps.find((s) => s.id === id)
  if (!x) return 'That swap is no longer waiting.'
  if (decidesOwn([x.from, x.to], decider.id)) return OWN_REQUEST
  const refused = deciderRefusal(decider, 'Deciding a shift swap')
  if (refused) return refused
  if (x.st !== 'pending') return 'That swap has already been decided.'
  store.update((l) => ({ ...l, swaps: l.swaps.map((s) => (s.id === id ? { ...s, st, by: decider.n } : s)) }))
  return null
}

export function requestSwap(actor: Actor, from: string, to: string, date: string, why: string): string | null {
  if (actor.id !== from) return 'A swap is asked for by the person giving up the shift.'
  const off = askOff('swap')
  if (off) return off
  const day = parseDate(date)
  if (Number.isNaN(day.getTime())) return `Write the day as ${currentDateFormat()}.`
  store.update((l) => ({
    ...l,
    swaps: [{ id: `S${9000 + l.swaps.length}`, from, to, d: usDate(day), why, st: 'pending' }, ...l.swaps],
  }))
  return null
}

export function cancelRequest(actor: Actor, kind: 'fix' | 'swap', id: string): string | null {
  const l = store.get()
  const r = kind === 'fix' ? l.corrections.find((x) => x.id === id) : l.swaps.find((x) => x.id === id)
  if (!r || r.st !== 'pending') return 'That request has already been decided.'
  if (('who' in r ? r.who : r.from) !== actor.id) return 'Only the person who asked can cancel a request.'
  store.update((x) => (kind === 'fix' ? { ...x, corrections: x.corrections.filter((c) => c.id !== id) } : { ...x, swaps: x.swaps.filter((w) => w.id !== id) }))
  return null
}

export function setWaived(actor: Actor, id: string, waived: boolean): string | null {
  const refused = refusal(actor, ATTENDANCE_DECIDER, 'Waiving a late mark')
  if (refused) return refused
  store.update((l) => ({ ...l, late: l.late.map((x) => (x.id === id ? { ...x, waived } : x)) }))
  return null
}

const NO_CHECK_IN = 'No check-in recorded'

const recorded = (l: Ledger, who: string, day: Date): string => {
  const late = l.late.find((x) => x.who === who && iso(x.d) === iso(day))
  if (late) return `Checked in at ${ist(late.at)}`
  const p = l.punches.find((x) => x.who === who && x.kind === 'in' && x.d === usDate(day))
  return p ? `Checked in at ${ist(p.t)}` : NO_CHECK_IN
}

export function requestCorrection(actor: Actor, personId: string, date: string, ask: string, place: Place | null = null): string | null {
  if (actor.id !== personId) return 'A correction is asked for by the person whose day it is.'
  const off = askOff('fix')
  if (off) return off
  const day = parseDate(date)
  if (Number.isNaN(day.getTime())) return `Write the day as ${currentDateFormat()}.`
  if (iso(day) > iso(toIst(now()))) return 'That day has not happened yet.'
  if (!ask.trim()) return 'Say what really happened that day.'
  const l = store.get()
  if (l.corrections.some((c) => c.who === personId && c.st === 'pending' && iso(c.d) === iso(day)))
    return `You already asked to correct ${fmtDate(day)}. Wait for that decision.`
  const was = recorded(l, personId, day)
  if (place && was === NO_CHECK_IN) return `There is no check-in on ${fmtDate(day)} to put a place on. Ask for the missing check-in instead.`
  const c: Regularisation = { id: nextId('R', l.corrections.map((x) => x.id)), who: personId, d: day, was, ask: ask.trim(), ...(place ? { place } : {}), st: 'pending' }
  store.update((x) => ({ ...x, corrections: [c, ...x.corrections] }))
  return null
}
