import type { SlaRule } from '@/data/budget'
import type { Product } from '@/data/types'
import { curStageOf, defaultRule, orderPlan } from '@/domain/assignment/sla'
import { allOrders } from '@/domain/orders/orders'
import { deliveryOf } from '@/domain/orders/orderState'

export const underPromised = (sla: SlaRule[], products: Product[]): Product[] => {
  const fb = defaultRule(sla)
  return products.filter((p) => !sla.some((x) => x.pr === p.id) && p.h > fb.h)
}

export const riskyOrders = () =>
  allOrders()
    .filter((o) => !o.done)
    .map((o) => ({ o, p: orderPlan(o) }))
    .filter((x) => x.p.behind || x.p.doomed)
    .map(({ o, p }) => ({ o, p, stage: curStageOf(o), sent: deliveryOf(o) }))
