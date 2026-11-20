import type { Order } from '@/data/types'
import { fmtDate, fmtDT, MONTHS } from '@/shared/lib/format'
import type { CsvRow } from '@/shared/lib/csv'

const inMonth = (d: Date | null | undefined, today: Date) => !!d && d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth()

export function monthOf(received: readonly Order[], sent: readonly Order[], open: number, today: Date, exact?: { received: number; sent: number }) {
  const start = new Date(today.getFullYear(), today.getMonth(), 1)
  const recv = received.filter((o) => inMonth(o.recv, today))
  const done = sent.filter((o) => inMonth(o.sentAt ?? o.due, today))
  return {
    span: `${fmtDate(start)} – ${fmtDate(today)}`,
    name: MONTHS[today.getMonth()] ?? '',
    received: exact?.received ?? recv.length,
    sent: exact?.sent ?? done.length,
    open,
  }
}

export const ordersCsv = (orders: readonly Order[], product: (code: string) => string, status: (code: string) => string): CsvRow[] => [
  ['Order', 'Property', 'County', 'State', 'Product', 'Status', 'Received (ET)', 'Due (ET)'],
  ...orders.map((o) => [o.id, o.prop, o.co, o.st, product(o.pr), status(o.stt), fmtDT(o.recv), fmtDT(o.due)]),
]
