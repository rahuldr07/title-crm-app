import { useStageName } from '@/domain/company/naming'
import { curStageOf } from '@/domain/assignment/sla'
import type { EditedOrder } from '@/domain/orders/orders'
import { ASSIGN_STAGES } from '@/data/org'
import { fmtDate, fmtHour } from '@/shared/lib/format'
import { DataTable } from '@/shared/ui/DataTable'

export function ReceivedOrders({ list, emptyText }: { list: EditedOrder[]; emptyText: string }) {
  const stageName = useStageName()
  return (
    <DataTable
      min={920}
      cols={[
        { l: '#', w: 40, f: 0, sort: false },
        { l: 'Arrived', w: 110, f: 0 },
        { l: 'Order', w: 150, f: 0 },
        { l: 'Client', w: 130, f: 0 },
        { l: 'Product', w: 150, f: 0 },
        { l: 'Where it is now' },
        { l: 'County', w: 130, f: 0 },
      ]}
      rows={list.map((o, oi) => {
        const st = curStageOf(o)
        const at = st ? ASSIGN_STAGES.indexOf(st) : ASSIGN_STAGES.length
        return {
          id: o.id,
          c: [
            { v: oi + 1, mono: true, tone: 'gr' },
            { v: fmtHour(o.recv.getHours()), s: fmtDate(o.recv), mono: true, sort: +o.recv },
            { v: o.id, mono: true },
            { v: o.cl, small: true },
            { v: o.pr, small: true },
            st
              ? { v: stageName(st), small: true, s: `stage ${at + 1} of ${ASSIGN_STAGES.length}`, sort: at }
              : { v: 'Completed', small: true, tone: 'ok', s: `all ${at} stages done`, sort: at },
            { v: o.co || o.st, small: true },
          ],
        }
      })}
      emptyText={emptyText}
    />
  )
}
