import type { Order } from '@/data/types'
import { deliveryOf } from '@/domain/orders/orderState'

export const dashRows = (orders: readonly Order[], stageName: (k: string) => string) =>
  orders.map((o) => ({
    o,
    sent: deliveryOf(o),
    age: o.age.replace(/ in (.+)$/, (_, s: string) => ` in ${stageName(s)}`),
  }))
