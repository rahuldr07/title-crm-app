import { z } from 'zod/mini'
import { RECENT_PREFIX } from '@/domain/auth/lastSeen'

const Recents = z.array(z.object({ key: z.string(), label: z.string() }))

const MOST = 20

export type Recent = z.infer<typeof Recents>[number]

export function recentsOf(personId: string): Recent[] {
  try {
    const was = Recents.safeParse(JSON.parse(localStorage.getItem(RECENT_PREFIX + personId) ?? '[]'))
    return was.success ? was.data : []
  } catch {
    return []
  }
}

export function remember(personId: string, recent: Recent): void {
  try {
    const list = [recent, ...recentsOf(personId).filter((r) => r.key !== recent.key)].slice(0, MOST)
    localStorage.setItem(RECENT_PREFIX + personId, JSON.stringify(list))
  } catch {
    return
  }
}
