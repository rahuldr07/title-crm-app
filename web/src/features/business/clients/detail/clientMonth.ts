import type { Order } from '@/data/types'
import { fmtDate, fmtDT, MONTHS } from '@/shared/lib/format'
import { isOpen } from '@/domain/orders/orderState'
import type { CsvRow } from '@/shared/lib/csv'

const inMonth = (d: Date | null | undefined, today: Date) => !!d && d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth()

export function monthOf(orders: readonly Order[], today: Date) {
  const start = new Date(today.getFullYear(), today.getMonth(), 1)
  return {
    span: `${fmtDate(start)} – ${fmtDate(today)}`,
    name: MONTHS[today.getMonth()] ?? '',
    received: orders.filter((o) => inMonth(o.recv, today)).length,
    sent: orders.filter((o) => o.done && inMonth(o.sentAt ?? o.due, today)).length,
    open: orders.filter(isOpen).length,
  }
}

export const ordersCsv = (orders: readonly Order[], product: (code: string) => string, status: (code: string) => string): CsvRow[] => [
  ['Order', 'Property', 'County', 'State', 'Product', 'Status', 'Received (ET)', 'Due (ET)'],
  ...orders.map((o) => [o.id, o.prop, o.co, o.st, product(o.pr), status(o.stt), fmtDT(o.recv), fmtDT(o.due)]),
]
