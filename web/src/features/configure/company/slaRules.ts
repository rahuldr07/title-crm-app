import { curStageOf, orderPlan } from '@/domain/assignment/sla'
import { allOrders } from '@/domain/orders/orders'
import { deliveryOf } from '@/domain/orders/orderState'

export const riskyOrders = () =>
  allOrders()
    .filter((o) => !o.done)
    .map((o) => ({ o, p: orderPlan(o) }))
    .filter((x) => x.p.behind || x.p.doomed)
    .map(({ o, p }) => ({ o, p, stage: curStageOf(o), sent: deliveryOf(o) }))
