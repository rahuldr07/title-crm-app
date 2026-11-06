import { now } from '@/shared/lib/clock'
import { r2 } from '@/shared/lib/format'
import { balance, dueOn } from './invoices'
import type { Client, Invoice } from '@/data/types'

export const AGE_BUCKETS = ['Not yet due', '1–30 days', '31–60 days', '61–90 days', 'Over 90 days'] as const

export type AgeBucket = (typeof AGE_BUCKETS)[number]

const DAY = 86_400_000

export function daysPastDue(i: Invoice, terms: string, today: Date = now()): number {
  const late = +today - +dueOn(i, terms)
  return late > 0 ? Math.ceil(late / DAY) : 0
}

export function bucketOf(days: number): AgeBucket {
  if (days <= 0) return 'Not yet due'
  if (days <= 30) return '1–30 days'
  if (days <= 60) return '31–60 days'
  if (days <= 90) return '61–90 days'
  return 'Over 90 days'
}

export interface AgeRow {
  cl: string
  owed: Record<AgeBucket, number>
  total: number
}

const empty = (): Record<AgeBucket, number> => Object.fromEntries(AGE_BUCKETS.map((b) => [b, 0])) as Record<AgeBucket, number>

export function ageing(invoices: readonly Invoice[], clients: readonly Pick<Client, 'n' | 'terms'>[], today: Date = now()): AgeRow[] {
  const terms = new Map(clients.map((c) => [c.n, c.terms]))
  const rows = new Map<string, AgeRow>()
  for (const i of invoices) {
    const bal = balance(i)
    if (bal <= 0) continue
    const row = rows.get(i.cl) ?? { cl: i.cl, owed: empty(), total: 0 }
    const b = bucketOf(daysPastDue(i, terms.get(i.cl) ?? '', today))
    row.owed[b] = r2(row.owed[b] + bal)
    row.total = r2(row.total + bal)
    rows.set(i.cl, row)
  }
  return [...rows.values()].sort((a, b) => b.total - a.total)
}

export function ageTotal(rows: readonly AgeRow[]): AgeRow {
  const owed = empty()
  for (const r of rows) for (const b of AGE_BUCKETS) owed[b] = r2(owed[b] + r.owed[b])
  return { cl: 'All clients', owed, total: r2(rows.reduce((a, r) => a + r.total, 0)) }
}
