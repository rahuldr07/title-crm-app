import type { Holiday } from '@/data/types'
import { dueOf, orderPlan } from '@/domain/assignment/sla'
import type { DayLoad } from '@/domain/orders/dayLoad'
import { deliveryOf } from '@/domain/orders/orderState'
import { parseUsDate } from '@/shared/lib/format'

export const greeting = (h: number) => (h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening')

export const nextHolidayFrom = (holidays: Holiday[], at: Date) =>
  holidays
    .map((h) => ({ h, dt: parseUsDate(h.d) }))
    .filter((x) => x.dt >= at)
    .sort((a, b) => +a.dt - +b.dt)[0]

export const queueRows = (open: DayLoad['items']) =>
  open.map(({ o, stage, hr }, i) => ({
    id: `${o.id}-${stage}-${i}`,
    o,
    stage,
    hr,
    checkpoint: orderPlan(o).rows.find((r) => r.stage === stage),
    due: dueOf(o),
    sent: deliveryOf(o),
  }))
