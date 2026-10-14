import type { Order } from '@/data/types'
import { usd } from '@/domain/clients/clients.map'
import { fromCents, sumMoney, toCents } from '@/domain/invoices/invoices.map'
import { money } from '@/shared/lib/format'

export const NOT_PRICED = 'not priced'

export type FeeView = Pick<Order, 'fee' | 'srv'>

export const feeAmount = (o: FeeView): string | null => (o.srv ? o.srv.feeText : fromCents(BigInt(Math.round(o.fee * 100))))

export const feeLabel = (o: FeeView): string => {
  const amount = feeAmount(o)
  return o.srv ? (amount === null ? NOT_PRICED : usd(amount)) : money(o.fee)
}

export const feeCell = (o: FeeView): string | number => {
  const amount = feeAmount(o)
  return amount === null ? NOT_PRICED : o.srv ? amount : o.fee
}

export interface FeeTotal {
  total: string
  unpriced: number
}

export function feeTotal(orders: readonly FeeView[]): FeeTotal {
  const amounts = orders.flatMap((o) => {
    const amount = feeAmount(o)
    return amount === null ? [] : [amount]
  })
  return { total: sumMoney(amounts), unpriced: orders.length - amounts.length }
}

export const totalLabel = (t: FeeTotal): string =>
  t.unpriced ? `${usd(t.total)} + ${t.unpriced} ${NOT_PRICED}` : usd(t.total)

export const totalCents = (t: FeeTotal): number => Number(toCents(t.total))
