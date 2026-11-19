import type { Person } from '@/data/types'
import type { WireBalances } from '@/domain/leave/leave.api'
import { leaveBalance } from '@/domain/leave/balance'
import { currentLeaveTypes } from '@/domain/leave/leaveStore'
import { r2 } from '@/shared/lib/format'

const daysText = (n: number) => `${r2(n)} day${n === 1 ? '' : 's'}`

export function seedLeaveLeft(person: Person): [type: string, left: string][] {
  const balance = leaveBalance(person.id)
  return currentLeaveTypes()
    .filter((t) => t.annual > 0 || t.k === 'co')
    .map((t) => [t.n, daysText(balance[t.k]?.left ?? 0)])
}

export const serverLeaveLeft = (b: WireBalances): [type: string, left: string][] => b.balances.map((x) => [x.name, daysText(r2(Number(x.left)))])
