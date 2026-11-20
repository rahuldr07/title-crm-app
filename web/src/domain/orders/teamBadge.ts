import { seedLook } from './desk'
import { dayLoadOf } from './dayLoad'
import { seedNobody } from './unplaced'
import { currentStaff } from '@/domain/people/roster'
import type { QueryClient } from '@tanstack/react-query'
import { fetchNobody, nobodyKey } from './nobody.api'

export function seedTeamBadge(meId: string, at: Date): number {
  const others = currentStaff().filter((p) => p.active !== false && p.dep.length > 0 && p.id !== meId)
  const loads = Object.fromEntries(others.map((p) => [p.id, dayLoadOf(p)]))
  return seedLook(others, loads, at).size + seedNobody(at).urgent
}

export const serverTeamUrgent = async (client: QueryClient, account: { account_id: string; tenant_id: string } | null): Promise<number> =>
  (await client.fetchQuery({ queryKey: nobodyKey(account), queryFn: fetchNobody, staleTime: 10_000 })).urgent
