import { ISTATUS } from '@/data/business'
import { fmtDate, labelOf, money } from '@/shared/lib/format'
import type { CsvRow } from '@/shared/lib/csv'
import { balance, EMPTY_RANGE, inRange, outstandingOf, RANGE_PRESETS, rangeForMonth, rangeMonth, sameRange, sumBy, type DateRange } from '@/domain/invoices/invoices'
import { billableOrders, clientFigures } from '@/domain/invoices/billing'
import { issueWhy } from '@/shared/editors/invoices/billableFirst'
import type { Client, Invoice } from '@/data/types'
import type { TrackState } from '@/shared/ui/Track'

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

export type InvoiceState = 'draft' | 'issued' | 'sent' | 'part' | 'paid' | 'credited' | 'void'

export interface InvoiceWays { issue: boolean; send: boolean; pay: boolean; credit: boolean; void: boolean }

export function invoiceTrack(state: InvoiceState, ways: InvoiceWays): { label: string; state: TrackState }[] {
  const labels = ['Draft', 'Issued', ...(ways.send ? ['Sent'] : []), 'Paid']
  const at = state === 'draft' ? 0 : state === 'issued' ? 1 : state === 'sent' || state === 'part' ? (ways.send ? 2 : 1) : labels.length
  return labels.map((label, i) => ({ label, state: state === 'void' ? 'todo' : i < at ? 'done' : i === at ? 'now' : 'todo' }))
}

export function invoiceActions(state: InvoiceState, ways: InvoiceWays): { primary: 'issue' | 'send' | 'pay' | null; more: ('credit' | 'void' | 'csv' | 'client')[] } {
  const pay = ways.pay ? 'pay' : null
  const primary = state === 'draft' ? (ways.issue ? 'issue' : null) : state === 'issued' ? (ways.send ? 'send' : pay) : state === 'sent' || state === 'part' ? pay : null
  const owing = state === 'issued' || state === 'sent' || state === 'part'
  return {
    primary,
    more: [...(owing && ways.credit ? ['credit' as const] : []), ...(state === 'draft' && ways.void ? ['void' as const] : []), 'csv', 'client'],
  }
}

export const invoiceMark = (state: InvoiceState): 'DRAFT' | 'VOID' | undefined => (state === 'draft' ? 'DRAFT' : state === 'void' ? 'VOID' : undefined)

export const seedState = (i: Invoice): InvoiceState => (balance(i) <= 0 ? 'paid' : !i.sent ? 'issued' : i.paid > 0 ? 'part' : 'sent')

export function invoiceNote(state: InvoiceState, client: string, orders: string): { tone: 'info' | 'warning' | 'success'; title: string; text: string } | null {
  if (state === 'draft') return { tone: 'info', title: 'This is a draft', text: `${client} cannot see it and nothing is owed yet. Check the lines, then issue it. Orders sent after you made the draft are not on it.` }
  if (state === 'void') return { tone: 'warning', title: 'This draft was voided', text: `Its ${orders} are unbilled again and show under step 1 of Billing.` }
  if (state === 'paid' || state === 'credited') return { tone: 'success', title: 'Nothing more can be done to this invoice', text: `${state === 'paid' ? 'It is paid in full.' : 'It was credited in full.'} It stays on ${client}’s statement.` }
  return null
}

export const STATE_LABEL: Record<InvoiceState, [string, 'n' | 'b' | 'v' | 'r' | 'd']> = {
  draft: ['Draft', 'n'],
  issued: ['Issued, not sent', 'b'],
  sent: ['Sent, waiting for payment', 'b'],
  part: ['Part paid', 'r'],
  paid: ['Paid', 'v'],
  credited: ['Credited in full', 'n'],
  void: ['Void', 'n'],
}
