import type { Client, Invoice } from '@/data/types'
import { clientFigures } from '@/domain/invoices/billing'
import type { EditedOrder } from '@/domain/orders/orders'
import { receivedOn } from '@/domain/orders/received'
import { ASSIGN_STAGES } from '@/data/org'
import { feeTotal } from '@/domain/orders/orderFee'

export const intakeByClient = (os: readonly EditedOrder[], books: readonly Client[]) =>
  [...new Set(os.map((o) => o.cl))].sort().map((n) => {
    const mine = os.filter((o) => o.cl === n)
    return {
      n,
      count: mine.length,
      pct: Math.round((mine.length / os.length) * 100),
      value: feeTotal(mine),
      terms: books.find((c) => c.n === n)?.terms ?? '—',
    }
  })

export interface DayAssign {
  o: EditedOrder
  stage: string
  who: string
}

export const dayAssigns = (orders: readonly EditedOrder[], dk: string): DayAssign[] =>
  receivedOn(orders, dk).flatMap((o) =>
    ASSIGN_STAGES.flatMap((stage) => {
      const who = o.a[stage]
      return who ? [{ o, stage, who }] : []
    }),
  )

export const quietClients = (books: readonly Client[], ordering: readonly string[], invoices: readonly Invoice[]) =>
  books.filter((c) => !ordering.includes(c.n)).map((c) => ({ n: c.n, terms: c.terms, orders: clientFigures(c, invoices).orders }))
