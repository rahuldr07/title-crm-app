import { askOff } from '@/domain/company/asks'
import { OT, type Overtime } from '@/data/hrms'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { OWN_REQUEST, decidesOwn, refusal, type Actor } from '@/domain/auth/permissions'
import type { Person } from '@/data/types'
import { currentDateFormat, iso, parseDate, toIst, usDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'

const store = persistedStore<Overtime[]>('overtime', OT.map((o) => ({ ...o })))

export const useOvertime = (): Overtime[] => useStore(store)

export const currentOvertime = (): Overtime[] => store.get()

const OVERTIME_DECIDER = 'attendance.approve'

export const MAX_OVERTIME_MINUTES = 480

export function claimOvertime(actor: Actor, personId: string, d: string, minutes: number, why: string): string | null {
  if (actor.id !== personId) return 'Overtime is claimed by the person who worked it.'
  const off = askOff('ot')
  if (off) return off
  const day = parseDate(d)
  if (Number.isNaN(day.getTime())) return `Write the day as ${currentDateFormat()}.`
  if (iso(day) > iso(toIst(now()))) return 'Overtime is claimed for a day already worked, not one ahead.'
  if (minutes > MAX_OVERTIME_MINUTES) return 'At most eight hours in one claim.'
  store.update((list) => [
    { id: `O${9000 + list.length}`, who: personId, d: usDate(day), mins: minutes, why, st: 'pending', by: null },
    ...list,
  ])
  return null
}

export function cancelOvertime(actor: Actor, id: string): string | null {
  const o = store.get().find((x) => x.id === id)
  if (!o || o.st !== 'pending') return 'That claim has already been decided.'
  if (o.who !== actor.id) return 'Only the person who claimed it can cancel it.'
  store.update((list) => list.filter((x) => x.id !== id))
  return null
}

export function decideOvertime(
  decider: Pick<Person, 'id' | 'n' | 'r'>,
  id: string,
  st: 'approved' | 'rejected',
): string | null {
  const o = store.get().find((x) => x.id === id)
  if (!o) return 'That claim is no longer waiting.'
  if (decidesOwn([o.who], decider.id)) return OWN_REQUEST
  const refused = refusal(decider, OVERTIME_DECIDER, 'Deciding an overtime claim')
  if (refused) return refused
  if (o.st !== 'pending') return 'That claim has already been decided.'
  store.update((list) => list.map((x) => (x.id === id ? { ...x, st, by: decider.n } : x)))
  return null
}
