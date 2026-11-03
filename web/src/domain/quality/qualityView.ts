import { wallNow } from '@/shared/lib/clock'
import type { Window } from './quality.api'
import { iso } from '@/shared/lib/format'

export type Span = 'all' | '7' | '30' | '90'

export const SPANS: readonly (readonly [Span, string])[] = [
  ['all', 'All time'],
  ['30', 'Last 30 days'],
  ['90', 'Last 90 days'],
]

export function windowOf(span: Span): Window {
  if (span === 'all') return {}
  const t = wallNow()
  const from = new Date(t.getFullYear(), t.getMonth(), t.getDate() - (Number(span) - 1))
  return { since: iso(from), until: iso(t) }
}

export const spanLabel = (span: Span): string => SPANS.find(([k]) => k === span)?.[1].toLowerCase() ?? 'all time'
