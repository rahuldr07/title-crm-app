import { now } from '@/shared/lib/clock'
import { dueTone, SOON_HOURS, type DueTone } from '@/shared/lib/due'
import { DOC_REQ, hh, pausesClock } from '@/domain/assignment/sla'
import type { Assignments, OrderStatus } from '@/data/types'

export type Standing = 'done' | 'canceled' | 'paused' | 'late' | 'soon' | 'open'

const STANDING_REL: Record<Standing, string> = {
  done: 'delivered',
  canceled: 'canceled',
  paused: 'clock paused',
  late: 'past due',
  soon: `due within ${SOON_HOURS}h`,
  open: '',
}

export const overdueText = (hours: number, days: boolean): string =>
  days && hours > 48 ? `${Math.round(hours / 24)}d overdue` : `${Math.round(hours)}h overdue`

export const lateText = (hours: number, days: boolean): string => {
  if (days && hours > 48) return `${Math.round(hours / 24)}d`
  const m = Math.max(1, Math.round(hours * 60))
  const h = Math.floor(m / 60)
  return h ? (m % 60 ? `${h}h ${m % 60}m` : `${h}h`) : `${m}m`
}

export function dueMeta(d: Date, sent?: Date | null, standing?: Standing, ref: Date = now(), days = false): { tone: DueTone; rel: string; late?: string } {
  if (standing && standing !== 'done') return { tone: standing === 'open' ? dueTone(d, undefined, false, ref) : standing, rel: STANDING_REL[standing] }
  if (sent === null) return { tone: 'done', rel: 'delivered — no time on record' }
  if (sent) {
    const late = (sent.getTime() - d.getTime()) / 3600000
    return late > 0 ? { tone: 'late', rel: `delivered ${hh(late)} late` } : { tone: 'done', rel: 'delivered on time' }
  }
  const diff = (d.getTime() - ref.getTime()) / 3600000
  const rel =
    diff < 0
      ? overdueText(Math.abs(diff), days)
      : diff < 24
        ? `in ${Math.round(diff)}h`
        : `in ${Math.round(diff / 24)}d`
  return { tone: dueTone(d, undefined, false, ref), rel, ...(diff < 0 ? { late: lateText(-diff, days) } : {}) }
}

export interface Dueable {
  due: Date
  stt?: OrderStatus
  done?: boolean
  sentAt?: Date
  a?: Assignments
  srv?: { standing: Standing }
}

export const isOpen = (o: Dueable): boolean => !o.done && o.stt !== 'canc'

export const deliveryOf = (o: Dueable): Date | null | undefined =>
  o.srv?.standing === 'canceled' ? undefined : o.done ? (o.sentAt ?? null) : undefined

export type OrderState = 'done' | 'late' | 'soon' | 'open' | 'paused' | 'canceled'

export const standingOf = (o: Dueable): Standing | undefined => {
  if (o.srv) return o.srv.standing
  const state = orderState(o)
  return state === 'paused' || state === 'canceled' ? state : undefined
}

export function orderState(o: Dueable, ref: Date = now()): OrderState {
  if (o.srv) return o.srv.standing
  if (o.stt === 'canc') return 'canceled'
  if (o.done) return 'done'
  if (pausesClock(o.stt) && (o.stt !== 'docreq' || o.a?.[DOC_REQ])) return 'paused'
  const tone = dueTone(o.due, undefined, false, ref)
  return tone === 'late' || tone === 'soon' ? tone : 'open'
}

