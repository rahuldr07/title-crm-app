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

const sum = (list: readonly Invoice[], k: 'amt' | 'paid') => r2(list.reduce((a, i) => a + i[k], 0))

function broughtForward(settled: Invoice[]) {
  const first = settled[0]
  const last = settled.at(-1)
  if (!first || !last) return []
  const span = settled.length === 1 ? first.m : `${first.m} to ${last.m}`
  return [{ key: 'bf', on: last.issued, what: `${settled.length} invoice${settled.length === 1 ? '' : 's'}, ${span}, billed and paid before this register`, charge: sum(settled, 'amt'), credit: sum(settled, 'paid') }]
}

export function statementOf(client: Pick<Client, 'n' | 'terms'>, invoices: readonly Invoice[], payments: readonly Payment[], today: Date): Statement {
  const mine = invoices.filter((i) => i.cl === client.n).sort((a, b) => +a.issued - +b.issued)
  const ids = new Set(mine.map((i) => i.id))
  const later = (i: Invoice) => payments.filter((p) => p.inv === i.id).reduce((a, p) => a + p.amt, 0)
  const start = Math.min(...mine.filter((i) => balance(i) > 0 || later(i) > 0).map((i) => +i.issued))
  const events = [
    ...broughtForward(mine.filter((i) => +i.issued < start)),
    ...mine
      .filter((i) => +i.issued >= start)
      .flatMap((i) => {
        const earlier = r2(i.paid - later(i))
        return [
          { key: `${i.id}-i`, on: i.issued, what: `Invoice ${i.id} · ${i.m} · ${i.orders} orders`, charge: i.amt, credit: 0 },
          ...(earlier > 0 ? [{ key: `${i.id}-p`, on: i.issued, what: `Paid on ${i.id} before this register, on a day it did not keep`, charge: 0, credit: earlier }] : []),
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
