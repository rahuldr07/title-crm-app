import { INVOICES } from '@/data/business'
import { MONTHS, iso, midnight, monthLabel, parseIso, r2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { currentClients } from '@/domain/company/clients'
import { invoiceStore } from './invoiceStore'
import { billableOrders, linesOf, linesTotal } from './billing'
import type { Client, Invoice } from '@/data/types'

export const invoiceMonths = (list: readonly Invoice[]): string[] => [
  ...new Map([...list].sort((a, b) => a.mi - b.mi).map((i) => [i.m, i.mi] as const)).keys(),
]

const INVOICE_MONTHS = invoiceMonths(INVOICES)

function monthBounds(month: string): [string, string] {
  const [mon, year] = month.split(' ')
  const m = MONTHS.indexOf(mon ?? '')
  const y = Number(year)
  if (m < 0 || !Number.isFinite(y)) return ['', '']
  return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))]
}

export interface DateRange {
  from: string | null
  to: string | null
}

export const EMPTY_RANGE: DateRange = { from: null, to: null }

export function inRange(i: Invoice, { from, to }: DateRange): boolean {
  if (!from && !to) return true
  if (from && i.issued < parseIso(from)) return false
  if (to) {
    const end = parseIso(to)
    end.setHours(23, 59, 59)
    if (i.issued > end) return false
  }
  return true
}

export function rangeMonth({ from, to }: DateRange, months: readonly string[]): string {
  if (!from && !to) return 'all'
  for (const m of months) {
    const [a, b] = monthBounds(m)
    if (a === from && b === to) return m
  }
  return 'custom'
}

export function monthInRange(month: string, range: DateRange): boolean {
  const [a, b] = monthBounds(month)
  return (!range.from || b >= range.from) && (!range.to || a <= range.to)
}

export function rangeForMonth(month: string): DateRange {
  if (month === 'all' || month === 'custom') return EMPTY_RANGE
  const [from, to] = monthBounds(month)
  return { from, to }
}

export function normalise(range: DateRange): DateRange {
  const { from, to } = range
  return from && to && from > to ? { from: to, to: from } : range
}

const monthAt = (i: number) => INVOICE_MONTHS[i] ?? ''
const LAST_MONTH = INVOICE_MONTHS.length - 1

export const RANGE_PRESETS: [label: string, range: DateRange][] = [
  ['All time', EMPTY_RANGE],
  ['This month', rangeForMonth(monthAt(LAST_MONTH))],
  [
    'Last 3 months',
    {
      from: monthBounds(monthAt(Math.max(0, INVOICE_MONTHS.length - 3)))[0],
      to: monthBounds(monthAt(LAST_MONTH))[1],
    },
  ],
  [
    'Year to date',
    { from: monthBounds(monthAt(0))[0], to: monthBounds(monthAt(LAST_MONTH))[1] },
  ],
]

export const sameRange = (a: DateRange, b: DateRange) =>
  (a.from ?? null) === (b.from ?? null) && (a.to ?? null) === (b.to ?? null)

export const sumBy = (list: Invoice[], k: 'amt' | 'paid') =>
  r2(list.reduce((a, x) => a + x[k], 0))

export const balance = (i: Invoice) => r2(i.amt - i.paid)

export const outstandingOf = (list: Invoice[]) => r2(sumBy(list, 'amt') - sumBy(list, 'paid'))

type InvoiceStatus = Invoice['st']

const termDays = (terms: string): number => Number(/net\s*(\d+)/i.exec(terms)?.[1] ?? 0)

export function dueOn(i: Invoice, terms: string): Date {
  const d = new Date(i.issued)
  d.setDate(d.getDate() + termDays(terms))
  d.setHours(23, 59, 59, 999)
  return d
}

function statusOf(i: Invoice, terms: string, today: Date = now()): InvoiceStatus {
  if (balance(i) <= 0) return 'paid'
  if (today > dueOn(i, terms)) return 'overdue'
  return i.paid > 0 ? 'part' : 'open'
}

const SENT_ON_ISSUE = INVOICES.map((i) => ({ ...i, sent: i.issued }))

export function invoicesNow(clients: Client[] = currentClients()): Invoice[] {
  const terms = new Map(clients.map((c) => [c.n, c.terms]))
  const { issued, sent, payments } = invoiceStore.get()
  return [...issued, ...SENT_ON_ISSUE].map((kept) => {
    const on = sent[kept.id] ?? kept.sent
    const more = payments.reduce((a, p) => (p.inv === kept.id ? a + p.amt : a), 0)
    const i = { ...kept, ...(on ? { sent: on } : {}), paid: r2(kept.paid + more) }
    return { ...i, st: statusOf(i, terms.get(i.cl) ?? '') }
  })
}

export const unbilledOrders = (client: Pick<Client, 'n'>, invoices: Invoice[]): number => billableOrders(client.n, invoices).length

const monthNo = (d: Date) => d.getFullYear() * 12 + d.getMonth()

const [FIRST] = INVOICES
const MI_BASE = FIRST ? monthNo(FIRST.issued) - FIRST.mi : 0

export const monthIndex = (issued: Date): number => monthNo(issued) - MI_BASE

export interface InvoiceDraft {
  cl: string
  issued: Date
}

const lastDayBefore = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 0)

function latestFreeDay(mine: Invoice[], today: Date): Date | null {
  const taken = new Set(mine.map((i) => i.m))
  const first = Math.min(monthIndex(today), ...mine.map((i) => i.mi))
  for (let d = today; monthIndex(d) >= first; d = lastDayBefore(d)) if (!taken.has(monthLabel(d))) return d
  return null
}

export function draftOn(cl: string, issued: Date | null, list: Invoice[]) {
  const orders = issued ? billableOrders(cl, list, issued) : []
  const lines = linesOf(orders)
  return { orders, lines, amt: linesTotal(lines) }
}

export function draftFor(client: Client, list: Invoice[]) {
  const mine = list.filter((i) => i.cl === client.n).sort((a, b) => a.mi - b.mi)
  const today = midnight(now())
  const issued = latestFreeDay(mine, today)
  const next = monthLabel(new Date(today.getFullYear(), today.getMonth() + 1, 1))
  const waiting = unbilledOrders(client, list)
  return {
    cl: client.n,
    issued,
    ...draftOn(client.n, issued, list),
    why: issued
      ? null
      : `${client.n} has an invoice for every month from ${mine[0]?.m} to ${monthLabel(today)}, so ${waiting ? `the ${waiting} delivered since wait` : 'the next one waits'} until ${next} begins.`,
  }
}
