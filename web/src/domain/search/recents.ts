import { z } from 'zod/mini'
import { RECENT_PREFIX } from '@/domain/auth/lastSeen'

const Recents = z.array(z.object({ key: z.string(), label: z.string() }))

const MOST = 20

export function remember(personId: string, recent: z.infer<typeof Recents>[number]): void {
  const storeKey = RECENT_PREFIX + personId
  try {
    const was = Recents.safeParse(JSON.parse(localStorage.getItem(storeKey) ?? '[]'))
    const list = [recent, ...(was.success ? was.data : []).filter((r) => r.key !== recent.key)].slice(0, MOST)
    localStorage.setItem(storeKey, JSON.stringify(list))
  } catch {
    return
  }
}
