import { ISTATUS } from '@/data/business'
import { fmtDate, labelOf, money } from '@/shared/lib/format'
import type { CsvRow } from '@/shared/lib/csv'
import { balance, EMPTY_RANGE, inRange, outstandingOf, RANGE_PRESETS, rangeForMonth, rangeMonth, sameRange, sumBy, type DateRange } from '@/domain/invoices/invoices'
import { billableOrders, clientFigures } from '@/domain/invoices/billing'
import { issueWhy } from '@/shared/editors/invoices/billableFirst'
import type { Client, Invoice } from '@/data/types'

const bare = (n: number) => money(n).replace('$', '')

export const figure = (n: number) => (n ? bare(n) : '—')

export function rangeLabelOf(range: DateRange, month: string): string | null {
  if (month === 'all') return null
  if (month !== 'custom') return month
  return `${range.from ? fmtDate(new Date(range.from)) : 'anything'} to ${range.to ? fmtDate(new Date(range.to)) : 'now'}`
}

export const invoiceCsv = (list: readonly Invoice[]): CsvRow[] => [
  ['Invoice', 'Client', 'Code', 'Month', 'Orders', 'Amount', 'Paid', 'Outstanding', 'Status', 'Issued'],
  ...list.map((i) => [i.id, i.cl, i.code, i.m, i.orders, i.amt, i.paid, balance(i), labelOf(ISTATUS, i.st)[0], fmtDate(i.issued)]),
]

export function scopeLabel(client: string, rangeLabel: string | null, status: string): string {
  return (
    [client !== 'all' ? client : null, rangeLabel, status !== 'all' ? labelOf(ISTATUS, status)[0].toLowerCase() : null]
      .filter(Boolean)
      .join(' · ') || 'all invoices'
  )
}

export type Measure = 'amt' | 'out' | 'overdue'

export const MEASURES: [Measure, string][] = [
  ['amt', 'Invoiced'],
  ['out', 'Outstanding'],
  ['overdue', 'Overdue'],
]

const measured = (list: Invoice[], measure: Measure) =>
  measure === 'amt' ? sumBy(list, 'amt') : outstandingOf(measure === 'overdue' ? list.filter((i) => i.st === 'overdue') : list)

export function cellFor(all: Invoice[], name: string, m: string, range: DateRange, measure: Measure = 'amt') {
  const list = all.filter((i) => i.cl === name && i.m === m && inRange(i, range))
  return { amt: measured(list, measure), n: list.length }
}

export const monthTotal = (all: Invoice[], m: string, range: DateRange, measure: Measure = 'amt') =>
  measured(all.filter((i) => i.m === m && inRange(i, range)), measure)

export const grandTotal = (all: Invoice[], range: DateRange, measure: Measure = 'amt') => measured(all.filter((i) => inRange(i, range)), measure)

export function statusPills(inScope: Invoice[], active: string): [key: string, label: string, count: number][] {
  return [
    ['all', 'All', inScope.length],
    ...Object.entries(ISTATUS)
      .map(([k, v]) => [k, k === 'part' ? 'Part paid, not due' : v[0], inScope.filter((i) => i.st === k).length] as [string, string, number])
      .filter(([k, , n]) => n > 0 || k === active),
  ]
}

export function toBillRows(clients: readonly Client[], all: Invoice[]) {
  return clients
    .map((c) => {
      const waiting = billableOrders(c.n, all)
      return { c, f: clientFigures(c, all), why: issueWhy(c, all), oldest: waiting.length ? new Date(Math.min(...waiting.map((o) => +o.at))) : null }
    })
    .filter((r) => r.f.unbilled > 0)
    .sort((a, b) => Number(!!a.why) - Number(!!b.why) || b.f.unbilledAmt - a.f.unbilledAmt)
}

const PRESETS = RANGE_PRESETS.filter(([, r]) => r.from || r.to)

export const periodOptions = (months: readonly string[]): (readonly [string, string])[] => [
  ['all', 'All time'],
  ...PRESETS.map(([label]) => [`p:${label}`, label] as const),
  ...months.map((m) => [m, m] as const),
  ['custom', 'Custom dates'],
]

export function periodOf(range: DateRange, months: readonly string[], dates: boolean): string {
  if (dates) return 'custom'
  const preset = PRESETS.find(([, r]) => sameRange(r, range))
  return preset ? `p:${preset[0]}` : rangeMonth(range, months)
}

export function rangeOfPeriod(period: string, current: DateRange): DateRange {
  if (period === 'custom') return current
  if (period.startsWith('p:')) return PRESETS.find(([label]) => `p:${label}` === period)?.[1] ?? EMPTY_RANGE
  return rangeForMonth(period)
}
