import type { Person } from '@/data/types'
import { targetState } from '@/domain/orders/dayLoad'
import { availOn } from '@/domain/leave/leave'
import { now } from '@/shared/lib/clock'
import type { EditedOrder } from '@/domain/orders/orders'
import type { WireCapacityRow, WireStageCode } from '@/domain/assignment/assignment.api'
import { suggestionsFor } from '@/domain/assignment/suggestions'
import type { ListOpt } from './Combobox'

const AWAY = { leave: 'On leave today', shift: 'Off shift today' } as const

export function personOptions(
  people: readonly Person[],
  stage: string,
  value: string,
  orders: readonly EditedOrder[],
  note?: (person: Person) => string | undefined,
): ListOpt<string>[] {
  return people
    .filter((p) => p.dep.includes(stage) && (p.active !== false || p.id === value))
    .map((p) => {
      const { done, target, atTarget } = targetState(p, orders)
      const avail = availOn(p, now())
      const away = avail === 'ok' ? undefined : AWAY[avail]
      const desc = [away, note?.(p), atTarget ? 'At target. Picking them asks you to confirm.' : undefined].filter(Boolean).join('. ')
      return { v: p.id, label: p.n, avatar: p.n, meta: `${done}/${target}`, load: { done, target, over: atTarget }, ...(desc ? { desc } : {}) }
    })
}

export function capacityOptions(rows: readonly WireCapacityRow[], stage: WireStageCode): ListOpt<string>[] {
  return suggestionsFor(stage, rows).map((p) => {
    const over = p.room <= 0
    const desc = [p.available ? undefined : 'On leave or off shift today', over ? 'At target. Placing them asks for a reason.' : undefined].filter(Boolean).join('. ')
    return { v: p.staff_member_id, label: p.name, avatar: p.name, meta: `${p.load}/${p.target}`, load: { done: p.load, target: p.target, over }, ...(desc ? { desc } : {}) }
  })
}
