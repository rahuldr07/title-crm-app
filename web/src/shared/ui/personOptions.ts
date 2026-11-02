import type { Person } from '@/data/types'
import { targetState } from '@/domain/orders/dayLoad'
import type { EditedOrder } from '@/domain/orders/orders'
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
      const away = p.avail === 'ok' ? undefined : AWAY[p.avail]
      const desc = [away, note?.(p), atTarget ? 'At target. Picking them asks you to confirm.' : undefined].filter(Boolean).join('. ')
      return { v: p.id, label: p.n, avatar: p.n, meta: `${done}/${target}`, load: { done, target, over: atTarget }, ...(desc ? { desc } : {}) }
    })
}
