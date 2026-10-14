import { istStamp } from '@/shared/lib/ist'
import type { WireAlert, WireBadges, WireDashboard } from './reports.api'
import type { Alert } from '@/domain/alerts/alerts'

export const percentOf = (bps: number): number => bps / 100

export interface OnTimeView {
  pct: number | null
  target: number
  total: number
  late: number
  gap: number | null
  meets: boolean | null
}

export function onTimeView(w: WireDashboard['on_time']): OnTimeView {
  const pct = w.rate_bps === null ? null : percentOf(w.rate_bps)
  const target = percentOf(w.target_bps)
  return { pct, target, total: w.delivered, late: w.late, gap: pct === null ? null : pct - target, meets: w.meets_target }
}

export const pctText = (pct: number | null): string => (pct === null ? '—' : `${pct.toFixed(1)}%`)

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

const namesLine = (names: readonly string[]): string => {
  const unique = [...new Set(names)]
  return `${unique.slice(0, 3).join(', ')}${unique.length > 3 ? ' and others' : ''}`
}

export function alertFrom(w: WireAlert): Alert {
  const sev = w.severity
  const go = w.target
  switch (w.kind) {
    case 'broken_links':
      return {
        k: 'broken-links',
        sev,
        go,
        t: `${plural(w.count, 'county link')} not working`,
        d: `${namesLine(w.names)} — found by the check ${w.last_checked_at ? istStamp(w.last_checked_at) : 'not yet run'}`,
      }
    case 'link_check_due':
      return {
        k: 'link-check-due',
        sev,
        go,
        t: 'Link check is due',
        d: w.last_checked_at ? `Last ran ${istStamp(w.last_checked_at)}` : 'It has never run',
      }
    case 'past_due':
      return { k: 'past-due', sev, go, t: `${plural(w.count, 'order')} past due`, d: 'The client is already owed an explanation' }
    case 'follow_up':
      return { k: 'follow-up', sev, go, t: `${plural(w.count, 'lead')} need following up`, d: 'Flagged, or gone quiet on their own' }
    case 'thin_departments':
      return {
        k: 'thin-depts',
        sev,
        go,
        t: `${namesLine(w.names)} has nobody available`,
        d: 'Any order needing that stage has nowhere to go',
      }
  }
}

export interface NavCountsIn {
  overdue: number
  followUps: number
  brokenLinks: number
}

export function navCountsFrom(badges: WireBadges | null): NavCountsIn {
  return { overdue: badges?.past_due ?? 0, followUps: badges?.follow_ups ?? 0, brokenLinks: badges?.broken_links ?? 0 }
}

export function pipelineOf(w: WireDashboard): Record<string, number> {
  return Object.fromEntries(w.open_by_status.map((s) => [s.status, s.count]))
}

export const loadText = (open: number, people: number): string =>
  people === 0 ? (open === 0 ? 'no one placed, nothing waiting' : `${plural(open, 'order')} waiting and nobody placed`) : `${plural(open, 'order')} across ${plural(people, 'person').replace('persons', 'people')}`
