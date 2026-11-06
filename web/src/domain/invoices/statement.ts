import { r2 } from '@/shared/lib/format'
import { balance, dueOn } from './invoices'
import { daysPastDue } from './aging'
import type { Payment } from './invoiceStore'
import type { Client, Invoice } from '@/data/types'

interface StatementLine {
  key: string
  on: Date
  what: string
  charge: number
  credit: number
  running: number
}

export interface Statement {
  lines: StatementLine[]
  owed: number
  overdue: number
  open: { i: Invoice; due: Date; late: number; bal: number }[]
}

export function statementOf(client: Pick<Client, 'n' | 'terms'>, invoices: readonly Invoice[], payments: readonly Payment[], today: Date): Statement {
  const mine = invoices.filter((i) => i.cl === client.n)
  const ids = new Set(mine.map((i) => i.id))
  const events = [
    ...mine.flatMap((i) => {
      const later = payments.filter((p) => p.inv === i.id).reduce((a, p) => a + p.amt, 0)
      const earlier = r2(i.paid - later)
      return [
        { key: `${i.id}-i`, on: i.issued, what: `Invoice ${i.id} · ${i.m} · ${i.orders} orders`, charge: i.amt, credit: 0 },
        ...(earlier > 0 ? [{ key: `${i.id}-p`, on: i.issued, what: `Paid on ${i.id} before this register`, charge: 0, credit: earlier }] : []),
      ]
    }),
    ...payments
      .filter((p) => ids.has(p.inv))
      .map((p, n) => ({ key: `${p.inv}-${n}`, on: p.on, what: `Payment on ${p.inv}${p.ref ? ` · ${p.ref}` : ''}`, charge: 0, credit: p.amt })),
  ].sort((a, b) => +a.on - +b.on || b.charge - a.charge)
  let running = 0
  const lines = events.map((e) => {
    running = r2(running + e.charge - e.credit)
    return { ...e, running }
  })
  const open = mine
    .filter((i) => balance(i) > 0)
    .map((i) => ({ i, due: dueOn(i, client.terms), late: daysPastDue(i, client.terms, today), bal: balance(i) }))
    .sort((a, b) => +a.due - +b.due)
  return { lines, owed: running, overdue: r2(open.filter((o) => o.late > 0).reduce((a, o) => a + o.bal, 0)), open }
}
