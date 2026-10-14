import { now } from '@/shared/lib/clock'
import { fmtDate, fmtTime, TZ } from '@/shared/lib/format'
import type { ChipKind } from '@/data/types'
import { hh } from '@/domain/assignment/sla'

export type DueKind = 'late' | 'soon' | 'ok'

export const SOON_HOURS = 4

export type Standing = 'done' | 'canceled' | 'paused' | 'late' | 'soon' | 'open'

const STANDING_REL: Record<Standing, string> = {
  done: 'delivered',
  canceled: 'cancelled',
  paused: 'clock paused',
  late: 'past due',
  soon: `due within ${SOON_HOURS}h`,
  open: '',
}

export function dueMeta(d: Date, sent?: Date | null, standing?: Standing): { kind: DueKind; abs: string; rel: string } {
  const abs = `${fmtDate(d)} ${fmtTime(d)} ${TZ}`
  if (standing && standing !== 'done')
    return { kind: standing === 'late' ? 'late' : standing === 'soon' ? 'soon' : 'ok', abs, rel: STANDING_REL[standing] }
  if (sent === null) return { kind: 'ok', abs, rel: 'delivered — no time on record' }
  if (sent) {
    const late = (sent.getTime() - d.getTime()) / 3600000
    return late > 0 ? { kind: 'late', abs, rel: `delivered ${hh(late)} late` } : { kind: 'ok', abs, rel: 'delivered on time' }
  }
  const diff = (d.getTime() - now().getTime()) / 3600000
  const kind: DueKind = diff < 0 ? 'late' : diff < SOON_HOURS ? 'soon' : 'ok'
  const rel =
    diff < 0
      ? `${Math.abs(Math.round(diff))}h overdue`
      : diff < 24
        ? `in ${Math.round(diff)}h`
        : `in ${Math.round(diff / 24)}d`
  return { kind, abs, rel }
}

export interface Dueable {
  due: Date
  done?: boolean
  sentAt?: Date
  srv?: { standing: Standing }
}

export const deliveryOf = (o: Dueable): Date | null | undefined =>
  o.srv?.standing === 'canceled' ? undefined : o.done ? (o.sentAt ?? null) : undefined

export type OrderState = 'done' | 'late' | 'soon' | 'open' | 'paused' | 'canceled'

export function orderState(o: Dueable): OrderState {
  if (o.srv) return o.srv.standing
  if (o.done) return 'done'
  const { kind } = dueMeta(o.due)
  return kind === 'ok' ? 'open' : kind
}

const ORDER_CHIP: Record<OrderState, ChipKind> = { done: 'v', late: 'd', soon: 'b', open: 'b', paused: 'r', canceled: 'n' }

export const orderChipKind = (o: Dueable): ChipKind => ORDER_CHIP[orderState(o)]
