import type { StatusRow } from '@/domain/company/statuses'
import { stageKind } from '@/domain/orders/statusGlyph'
import { Card } from '@/shared/ui/Card'
import { Track, type TrackState } from '@/shared/ui/Track'
import { whoName } from '@/domain/people/roster'
import { orderState, type OrderState } from '@/domain/orders/orderState'
import type { Assignments, Order } from '@/data/types'

function steps(
  stt: string,
  done: boolean,
  standing: OrderState,
  statuses: readonly StatusRow[],
  assign: Assignments,
): { label: string; state: TrackState; meta?: string }[] {
  const flow = statuses.filter(([code]) => stageKind(code) === 'flow')
  const at = flow.findIndex(([code]) => code === stt)
  if (!done && at < 0) return []
  const stuck = standing === 'paused' || standing === 'late'
  return flow.map(([, [name]], i) => {
    const state: TrackState = done || i < at ? 'done' : i > at ? 'todo' : stuck ? 'blocked' : 'now'
    const owner = assign[name]
    return { label: name, state, ...(owner ? { meta: whoName(owner) } : {}) }
  })
}

export function OrderTrack({ o, statuses }: { o: Order; statuses: readonly StatusRow[] }) {
  const list = steps(o.stt, !!o.done, orderState(o), statuses, o.a)
  if (!list.length) return null
  return (
    <Card padded className="mb-4">
      <Track label="Order progress" steps={list} />
    </Card>
  )
}
