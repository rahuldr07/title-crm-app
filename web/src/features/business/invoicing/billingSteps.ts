import type { StepState } from '@/shared/ui/Steps'
import { dayGap, MONTHS, monthLabel, parseIso, r2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { balance, draftOn, invoiceMonths, monthIndex } from '@/domain/invoices/invoices'
import { AGE_BUCKETS, bucketOf, daysPastDue, type AgeBucket } from '@/domain/invoices/aging'
import { owes, sumMoney, toCents } from '@/domain/invoices/invoices.map'
import type { WireInvoice, WireUnbilled } from '@/domain/invoices/invoices.api'
import type { Client, Invoice } from '@/data/types'

export type BillStep = 'bill' | 'issue' | 'send' | 'pay' | 'overdue'

export interface BillingFacts { bill: number; issue: number | null; send: number | null; pay: number; overdue: number }

const ORDER: BillStep[] = ['bill', 'issue', 'send', 'pay', 'overdue']

export function billingSteps(f: BillingFacts): { id: BillStep; state: StepState; count: number }[] {
  const shown = ORDER.flatMap((id) => {
    const count = f[id]
    return count === null ? [] : [{ id, count }]
  })
  const first = shown.findIndex((s) => s.count > 0)
  return shown.map((s, i) => ({ ...s, state: i === first ? 'now' : s.count > 0 || (first >= 0 && i > first) ? 'todo' : 'done' }))
}

export type BillingView = 'month' | 'invoices' | 'unbilled' | 'owed'

const OLD_VIEWS: Record<string, BillingView> = { 'To bill': 'unbilled', Unbilled: 'unbilled', Ageing: 'owed', Invoices: 'invoices', 'Client × month': 'invoices' }

export function billingView(asked: string | undefined): BillingView {
  if (asked === 'invoices' || asked === 'unbilled' || asked === 'owed') return asked
  return (asked && Object.hasOwn(OLD_VIEWS, asked) ? OLD_VIEWS[asked] : undefined) ?? 'month'
}

export const VIEWS: [BillingView, string][] = [
  ['month', 'This month'],
  ['invoices', 'All invoices'],
  ['unbilled', 'Unbilled orders'],
  ['owed', 'Who owes what'],
]

export const STEP_COPY: Record<BillStep, { title: string; now: string; none: string; tag: string }> = {
  bill: { title: 'Ready to bill', now: 'These clients are ready to bill for {m}. Every order sent to them in the month is counted once.', none: 'Every client is drafted.', tag: 'to do' },
  issue: { title: 'Check the drafts and issue them', now: 'A draft can still change. Issuing gives it a number and a due date and closes it to edits.', none: 'No drafts are waiting.', tag: 'to do' },
  send: { title: 'Send to the client', now: 'The invoice goes by email to the client’s billing contact.', none: 'Nothing is waiting to be sent.', tag: 'to do' },
  pay: { title: 'Payments in', now: 'Record each payment when it reaches the bank. A part payment keeps the invoice open.', none: 'Nothing is out for payment yet.', tag: 'to do' },
  overdue: { title: 'Past due from earlier months', now: 'These are past their due date. A statement shows the client everything still open.', none: 'Nothing from earlier months is past due.', tag: 'to chase' },
}

export const stepText = (id: BillStep, state: StepState, count: number, month: string): string =>
  state === 'now' ? STEP_COPY[id].now.replace('{m}', month) : count ? 'Comes after the step above. To work these now, open All invoices.' : STEP_COPY[id].none

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

export const serverMonthLabel = (key: string): string => {
  const [y, m] = key.split('-').map(Number)
  return y && m ? `${MONTHS[m - 1] ?? ''} ${y}` : key
}

const monthDay = (label: string): Date | null => {
  const [mon, year] = label.split(' ')
  const m = MONTHS.indexOf(mon ?? '')
  return m < 0 || !Number(year) ? null : new Date(Number(year), m + 1, 0)
}

export const monthAfter = (label: string): string => {
  const end = monthDay(label)
  return end ? monthLabel(new Date(end.getFullYear(), end.getMonth() + 1, 1)) : label
}

export const seedMonths = (all: readonly Invoice[]): string[] => [...new Set([monthLabel(now()), ...invoiceMonths(all).reverse()])]

export const billDay = (label: string): Date | null => {
  const end = monthDay(label)
  return end && end > now() ? now() : end
}

interface SeedReady { c: Client; orders: number; amt: number; unpriced: number }

export function seedMonth(clients: readonly Client[], all: Invoice[], label: string) {
  const day = billDay(label)
  const mi = day ? monthIndex(day) : -1
  const ready: SeedReady[] = day
    ? clients.flatMap((c) => {
        if (all.some((i) => i.cl === c.n && i.m === label)) return []
        const d = draftOn(c.n, day, all)
        return d.orders.length ? [{ c, orders: d.orders.length, amt: d.amt, unpriced: d.orders.filter((o) => !(o.fee > 0)).length }] : []
      })
    : []
  const terms = new Map(clients.map((c) => [c.n, c.terms]))
  const mine = all.filter((i) => i.m === label)
  const send = mine.filter((i) => !i.sent)
  const pay = mine.filter((i) => i.sent && balance(i) > 0)
  const overdue = all.filter((i) => i.st === 'overdue' && i.mi < mi).map((i) => ({ i, late: daysPastDue(i, terms.get(i.cl) ?? '') }))
  return {
    ready,
    send,
    pay,
    overdue,
    facts: { bill: ready.length, issue: null, send: send.length, pay: pay.length, overdue: overdue.length } satisfies BillingFacts,
    figures: {
      toBill: r2(ready.reduce((a, r) => a + r.amt, 0)),
      toBillOrders: ready.reduce((a, r) => a + r.orders, 0),
      invoiced: r2(mine.reduce((a, i) => a + i.amt, 0)),
      invoices: mine.length,
      paid: r2(mine.reduce((a, i) => a + i.paid, 0)),
      late: r2(overdue.reduce((a, o) => a + balance(o.i), 0)),
    },
  }
}

export interface ServerReady { clientId: string; name: string; code: string; everyOrder: boolean; orders: WireUnbilled[]; total: string; unpriced: number }

export function serverMonth(invoices: readonly WireInvoice[], unbilled: readonly WireUnbilled[], month: string) {
  const by = new Map<string, ServerReady>()
  for (const o of unbilled.filter((u) => u.month === month)) {
    const r = by.get(o.client_id) ?? { clientId: o.client_id, name: o.client_name, code: o.client_code, everyOrder: o.invoices_every_order, orders: [], total: '0.00', unpriced: 0 }
    by.set(o.client_id, { ...r, orders: [...r.orders, o], total: sumMoney([r.total, o.fee]), unpriced: r.unpriced + (toCents(o.fee) > 0n ? 0 : 1) })
  }
  const ready = [...by.values()].sort((a, b) => a.name.localeCompare(b.name))
  const mine = invoices.filter((i) => i.month === month)
  const issue = invoices.filter((i) => i.status === 'draft' && (i.month === month || i.month === null))
  const pay = mine.filter(owes)
  const overdue = invoices.filter((i) => i.status === 'overdue' && (i.month ?? '') < month)
  const live = mine.filter((i) => i.status !== 'draft' && i.status !== 'void')
  return {
    ready,
    issue,
    pay,
    overdue,
    facts: { bill: ready.length, issue: issue.length, send: null, pay: pay.length, overdue: overdue.length } satisfies BillingFacts,
    figures: {
      toBill: sumMoney(ready.map((r) => r.total)),
      toBillOrders: ready.reduce((a, r) => a + r.orders.length, 0),
      invoiced: sumMoney(live.map((i) => i.total)),
      invoices: live.length,
      paid: sumMoney(live.map((i) => i.paid)),
      late: sumMoney(overdue.map((i) => i.outstanding)),
    },
  }
}

export const serverMonths = (invoices: readonly WireInvoice[], unbilled: readonly WireUnbilled[], today: string): string[] =>
  [...new Set([today, ...invoices.flatMap((i) => (i.month ? [i.month] : [])), ...unbilled.map((u) => u.month)])].sort().reverse()

export interface ServerAgeRow { name: string; owed: Record<AgeBucket, string>; total: string }

export function serverAgeing(invoices: readonly WireInvoice[], today: string): ServerAgeRow[] {
  const by = new Map<string, WireInvoice[]>()
  for (const i of invoices.filter(owes)) by.set(i.client_name, [...(by.get(i.client_name) ?? []), i])
  const late = (i: WireInvoice) => (i.due_on ? dayGap(parseIso(i.due_on), parseIso(today)) : 0)
  return [...by.entries()]
    .map(([name, list]) => ({
      name,
      owed: Object.fromEntries(AGE_BUCKETS.map((b) => [b, sumMoney(list.filter((i) => bucketOf(late(i)) === b).map((i) => i.outstanding))])) as Record<AgeBucket, string>,
      total: sumMoney(list.map((i) => i.outstanding)),
    }))
    .sort((a, b) => Number(toCents(b.total) - toCents(a.total)))
}
