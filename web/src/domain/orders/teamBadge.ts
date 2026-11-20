import { seedLook } from './desk'
import { dayLoadOf } from './dayLoad'
import { seedNobody } from './unplaced'
import { currentStaff } from '@/domain/people/roster'

export function seedTeamBadge(meId: string, at: Date): number {
  const others = currentStaff().filter((p) => p.active !== false && p.dep.length > 0 && p.id !== meId)
  const loads = Object.fromEntries(others.map((p) => [p.id, dayLoadOf(p)]))
  return seedLook(others, loads, at).size + seedNobody(at).urgent
}
