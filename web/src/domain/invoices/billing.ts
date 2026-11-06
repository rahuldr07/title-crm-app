import { PRODUCTS } from '@/data/catalog'
import { allOrders } from '@/domain/orders/orders'
import { midnight, r2 } from '@/shared/lib/format'
import type { Client, Invoice, InvoiceLine, Order } from '@/data/types'

export type Billable = Pick<Order, 'id' | 'cl' | 'pr' | 'fee'> & { at: Date }

type Billed = Pick<Order, 'id' | 'cl' | 'pr' | 'fee' | 'done' | 'sentAt' | 'due'>

const deliveredAt = (o: Pick<Order, 'done' | 'sentAt' | 'due'>): Date | null => (o.done ? (o.sentAt ?? o.due) : null)

const endOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)

function coverOf(cl: string, invoices: readonly Invoice[]): (id: string, at: Date) => boolean {
  const mine = invoices.filter((i) => i.cl === cl)
  const ids = new Set(mine.flatMap((i) => i.ids ?? []))
  const summaries = mine.filter((i) => !i.ids).map((i) => +midnight(i.issued))
  const before = summaries.length ? Math.max(...summaries) : -Infinity
  return (id, at) => ids.has(id) || +at < before
}

export function billableOrders(
  cl: string,
  invoices: readonly Invoice[],
  upTo?: Date | null,
  orders: readonly Billed[] = allOrders(),
): Billable[] {
  const covered = coverOf(cl, invoices)
  const last = upTo ? +endOf(upTo) : Infinity
  return orders.flatMap((o) => {
    const at = deliveredAt(o)
    return o.cl === cl && at && +at <= last && !covered(o.id, at) ? [{ id: o.id, cl: o.cl, pr: o.pr, fee: o.fee, at }] : []
  })
}

function openOrders(cl: string, invoices: readonly Invoice[], orders: readonly Billed[] = allOrders()): number {
  const covered = coverOf(cl, invoices)
  return orders.filter((o) => {
    if (o.cl !== cl) return false
    const at = deliveredAt(o)
    return !at || !covered(o.id, at)
  }).length
}

const productRank = (pr: string) => {
  const i = PRODUCTS.findIndex((p) => p.id === pr)
  return i < 0 ? PRODUCTS.length : i
}

export function linesOf(orders: readonly Pick<Billable, 'pr' | 'fee'>[]): InvoiceLine[] {
  const by = new Map<string, InvoiceLine>()
  for (const o of orders) {
    const key = `${o.pr}|${o.fee}`
    const line = by.get(key) ?? { pr: o.pr, qty: 0, unit: o.fee, amt: 0 }
    by.set(key, { ...line, qty: line.qty + 1, amt: r2(line.amt + o.fee) })
  }
  return [...by.values()].sort((a, b) => productRank(a.pr) - productRank(b.pr) || a.unit - b.unit)
}

export const linesTotal = (lines: readonly InvoiceLine[]): number => r2(lines.reduce((a, l) => a + l.amt, 0))

export interface ClientFigures {
  orders: number
  invoiced: number
  paid: number
  outstanding: number
  overdue: number
  unbilled: number
  unbilledAmt: number
  invoices: number
}

export function clientFigures(client: Pick<Client, 'n'>, invoices: readonly Invoice[], orders: readonly Billed[] = allOrders()): ClientFigures {
  const mine = invoices.filter((i) => i.cl === client.n)
  const waiting = billableOrders(client.n, invoices, null, orders)
  const invoiced = r2(mine.reduce((a, i) => a + i.amt, 0))
  const paid = r2(mine.reduce((a, i) => a + i.paid, 0))
  return {
    orders: mine.reduce((a, i) => a + i.orders, 0) + openOrders(client.n, invoices, orders),
    invoiced,
    paid,
    outstanding: r2(invoiced - paid),
    overdue: r2(mine.filter((i) => i.st === 'overdue').reduce((a, i) => a + i.amt - i.paid, 0)),
    unbilled: waiting.length,
    unbilledAmt: r2(waiting.reduce((a, o) => a + o.fee, 0)),
    invoices: mine.length,
  }
}

export interface BillingGlance {
  unbilled: number
  unbilledAmt: number
  clientsToBill: number
  outstanding: number
  overdue: number
  overdueInvoices: number
}

export function billingGlance(clients: readonly Pick<Client, 'n'>[], invoices: readonly Invoice[], orders: readonly Billed[] = allOrders()): BillingGlance {
  const each = clients.map((c) => clientFigures(c, invoices, orders))
  const late = invoices.filter((i) => i.st === 'overdue' && i.amt > i.paid)
  return {
    unbilled: each.reduce((a, f) => a + f.unbilled, 0),
    unbilledAmt: r2(each.reduce((a, f) => a + f.unbilledAmt, 0)),
    clientsToBill: each.filter((f) => f.unbilled > 0).length,
    outstanding: r2(invoices.reduce((a, i) => a + i.amt - i.paid, 0)),
    overdue: r2(late.reduce((a, i) => a + i.amt - i.paid, 0)),
    overdueInvoices: late.length,
  }
}
