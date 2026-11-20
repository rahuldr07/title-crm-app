import { seedLook } from './desk'
import { dayLoadOf } from './dayLoad'
import { openExceptions } from './orders'
import { serverUrgent, unplacedCounts, unplacedOrders } from './unplaced'
import { currentStaff } from '@/domain/people/roster'

export function seedTeamBadge(meId: string, at: Date): number {
  const others = currentStaff().filter((p) => p.active !== false && p.dep.length > 0 && p.id !== meId)
  const loads = Object.fromEntries(others.map((p) => [p.id, dayLoadOf(p)]))
  return seedLook(others, loads, at).size + unplacedCounts(unplacedOrders(openExceptions(), at)).urgent
}

export { serverUrgent }
