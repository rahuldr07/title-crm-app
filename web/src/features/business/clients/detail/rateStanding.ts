import type { WireRate } from '@/domain/clients/clients.api'

export type Standing = 'force' | 'scheduled' | 'superseded'

export const STANDING: Record<Standing, [string, 'v' | 'b' | 'n']> = {
  force: ['In force', 'v'],
  scheduled: ['Scheduled', 'b'],
  superseded: ['Superseded', 'n'],
}

export function standings(rates: WireRate[], today: string): Map<string, Standing> {
  const out = new Map<string, Standing>()
  const live = rates.filter((r) => r.effective_from <= today)
  for (const r of rates) out.set(r.id, r.effective_from > today ? 'scheduled' : 'superseded')
  for (const product of new Set(rates.map((r) => r.product_id))) {
    const mine = live.filter((r) => r.product_id === product).sort((a, b) => b.effective_from.localeCompare(a.effective_from))
    const winner = mine.find((r) => r.client_id !== null) ?? mine[0]
    if (winner) out.set(winner.id, 'force')
  }
  return out
}
