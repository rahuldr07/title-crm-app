import { ASSIGN_STAGES } from '@/data/org'
import type { Arrival } from '@/domain/assignment/day'
import { assigneeOn } from '@/domain/orders/orders'

export const arrivalRows = (orders: readonly Arrival[], hour: number | null) =>
  (hour ? orders.filter((o) => o.hr === hour) : orders.slice(-14).reverse()).map((o) => ({
    o,
    who: ASSIGN_STAGES.map((s) => [s, assigneeOn(o.id, s)] as const),
  }))
