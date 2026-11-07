import { QC_CRITERIA, QC_SCALE } from '@/domain/quality/quality'
import { ratingAverage, ratingComplete } from '@/domain/orders/orders'
import { staleness, needsFollowUp } from '@/domain/leads/leads'
import { STALE_BAD, STALE_WARN } from '@/data/business'
import { dayGap } from '@/shared/lib/format'
import type { Lead } from '@/data/types'
import { INVOICES } from '@/data/business'
import { CLIENTS } from '@/data/catalog'
import { balance, monthBounds, outstandingOf, statusOf, sumBy } from '@/domain/invoices/invoices'
import { orderState } from '@/domain/orders/orderState'
import { diverge, emit, money, NOW, type Case } from './lib'

const fields = QC_CRITERIA.map(([, f]) => f)

export function exportOrders(): void {
  exportOrderState()
  const rate: Case[] = []
  const values = [0, 1, 2, 3, 4, 5, 6]
  for (const acc of values)
    for (const comp of values)
      for (const fmt of values) {
        const scores = { acc, comp, fmt }
        const r = { who: 'x', scores, comment: '' }
        const lowest = Math.min(acc, comp, fmt)
        rate.push({
          id: `${acc}${comp}${fmt}`,
          input: { accuracy: acc, completeness: comp, format: fmt },
          output: ratingComplete(r)
            ? { complete: true, average: ratingAverage(r).toFixed(2), defect: lowest <= 3 }
            : { complete: false },
        })
      }
  emit('quality/rating', { fixture: { scale: QC_SCALE.map(([s]) => s), criteria: fields }, cases: rate })

  const summary: Case[] = []
  for (const rows of [
    [],
    [[5, 5, 5]],
    [[5, 4, 3]],
    [[1, 2, 3], [5, 5, 5]],
    [[4, 4, 4], [4, 4, 5], [3, 5, 5]],
    [[5, 5, 4], [5, 4, 5], [4, 5, 5], [2, 5, 5]],
    [[3, 3, 3], [3, 3, 3], [3, 3, 4]],
  ] as number[][][]) {
    const entries = rows.map(([a, c, f]) => ({ acc: a ?? 0, comp: c ?? 0, fmt: f ?? 0 }))
    const count = entries.length
    const avgs = entries.map((e) => (e.acc + e.comp + e.fmt) / 3)
    summary.push({
      id: JSON.stringify(rows),
      input: { rows },
      output: {
        count,
        accuracy: count ? (entries.reduce((t, e) => t + e.acc, 0) / count).toFixed(2) : null,
        completeness: count ? (entries.reduce((t, e) => t + e.comp, 0) / count).toFixed(2) : null,
        format: count ? (entries.reduce((t, e) => t + e.fmt, 0) / count).toFixed(2) : null,
        overall: count ? (avgs.reduce((t, a) => t + a, 0) / count).toFixed(2) : null,
        defects: entries.filter((e) => Math.min(e.acc, e.comp, e.fmt) <= 3).length,
      },
    })
  }
  emit('quality/summary', { cases: summary })

  const leadCases: Case[] = []
  const day = 86400000
  for (const status of ['new', 'contacted', 'interested', 'notnow', 'won', 'lost'] as const)
    for (const idle of [0, 1, 13, 14, 15, 29, 30, 31, 90])
      for (const flag of [false, true]) {
        const lead: Lead = {
          id: 'x', co: '', loc: '', st: status, own: '', flag, contacts: [],
          notes: [{ w: '', at: new Date(NOW.getTime() - idle * day - 3600000), t: '' }],
        }
        leadCases.push({
          id: `${status}/${idle}/${flag}`,
          input: { status, idle_days: idle, flagged: flag, warn_days: STALE_WARN, bad_days: STALE_BAD },
          output: { staleness: staleness(lead), needs_follow_up: needsFollowUp(lead) },
        })
      }
  emit('leads/staleness', { cases: leadCases })

  const terms = new Map(CLIENTS.map((c) => [c.n, c.terms]))
  const status: Case[] = []
  for (const inv of INVOICES) {
    const t = terms.get(inv.cl) ?? ''
    status.push({
      id: inv.id,
      input: { total: money(inv.amt), paid: money(inv.paid), issued: inv.issued.toISOString().slice(0, 10), terms: t, today: '2026-08-03' },
      output: { status: statusOf(inv, t, NOW), balance: money(balance(inv)) },
    })
  }
  const edges: [string, number, number, string, string][] = [
    ['edge_paid_today', 100, 100, 'Net 30', '2026-07-04'],
    ['edge_due_today', 100, 0, 'Net 30', '2026-07-04'],
    ['edge_due_yesterday', 100, 0, 'Net 30', '2026-07-03'],
    ['edge_part_overdue', 100, 40, 'Net 15', '2026-07-01'],
    ['edge_part_open', 100, 40, 'Net 30', '2026-07-20'],
    ['edge_cent', 0.3, 0.1 + 0.2, 'Net 30', '2026-07-20'],
    ['edge_per_order', 100, 0, 'Per order', '2026-07-31'],
  ]
  for (const [id, amt, paid, t, issued] of edges) {
    const [y, m, d] = issued.split('-').map(Number)
    const inv = { ...INVOICES[0]!, id, amt, paid, issued: new Date(y!, m! - 1, d!) }
    status.push({
      id,
      input: { total: money(amt), paid: money(paid), issued, terms: t, today: '2026-08-03' },
      output: { status: statusOf(inv, t, NOW), balance: money(balance(inv)) },
    })
  }
  emit('invoices/status', { cases: status })

  const totals: Case[] = []
  const byClient = new Map<string, typeof INVOICES>()
  for (const inv of INVOICES) byClient.set(inv.cl, [...(byClient.get(inv.cl) ?? []), inv])
  for (const [cl, list] of byClient)
    totals.push({
      id: cl,
      input: { totals: list.map((i) => money(i.amt)), paid: list.map((i) => money(i.paid)) },
      output: { total: money(sumBy(list, 'amt')), paid: money(sumBy(list, 'paid')), outstanding: money(outstandingOf(list)) },
    })
  for (const amounts of [['0.10', '0.20'], ['1.005', '1.005'], ['0.1', '0.2', '0.3'], ['19.99', '19.99', '19.99'], ['2.675'], ['1.255', '1.255']]) {
    const list = amounts.map((a) => ({ ...INVOICES[0]!, amt: Number(a), paid: 0 }))
    totals.push({
      id: amounts.join('+'),
      input: { totals: amounts, paid: amounts.map(() => '0') },
      output: { total: money(sumBy(list, 'amt')), paid: '0.00', outstanding: money(outstandingOf(list)) },
    })
  }
  emit('invoices/totals', { cases: totals })

  const months: Case[] = []
  for (const m of ['Jan 2026', 'Feb 2026', 'Feb 2028', 'Mar 2026', 'Dec 2026', 'Jun 2026'])
    months.push({ id: m, input: { month: m }, output: monthBounds(m) })
  emit('invoices/month_bounds', { cases: months })
  void dayGap
}

const HOUR = 3600000
const CANCELED = 'A cancelled order is not done and counts as late in the prototype; cancellation is terminal (section 13)'

export function exportOrderState(): void {
  const cases: Case[] = []
  for (const hours of [-48, -1, -0.001, 0, 0.5, 3.99, 4, 4.01, 24]) {
    const due = new Date(NOW.getTime() + hours * HOUR)
    for (const status of ['open', 'done', 'canceled'] as const) {
      const found = orderState({ due, done: status === 'done' })
      const c: Case = { id: `${status}/${hours}`, input: { status, due: due.toISOString() }, output: found }
      cases.push(status === 'canceled' ? diverge(c, 'canceled', CANCELED) : c)
    }
  }
  emit('orders/state', { fixture: { now: NOW.toISOString() }, cases })
}
