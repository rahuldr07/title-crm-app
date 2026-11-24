import { z } from 'zod/mini'

const Seen = z.object({
  account_id: z.string(),
  tenant_id: z.string(),
  email: z.string(),
  name: z.string(),
  company_name: z.string(),
})

export type LastSeen = z.infer<typeof Seen>

const KEY = 'titlecrm.last-seen'

export function parseLastSeen(raw: string | null): LastSeen | null {
  if (!raw) return null
  try {
    const parsed = Seen.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function readLastSeen(): LastSeen | null {
  try {
    return parseLastSeen(sessionStorage.getItem(KEY))
  } catch {
    return null
  }
}

export function writeLastSeen(who: LastSeen): void {
  try {
    const { account_id, tenant_id, email, name, company_name } = who
    sessionStorage.setItem(KEY, JSON.stringify({ account_id, tenant_id, email, name, company_name }))
  } catch {
    return
  }
}

export function clearLastSeen(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    return
  }
}

export const RECENT_PREFIX = 'titlecrm.recent.'

export function clearRecents(): void {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(RECENT_PREFIX))
      .forEach((key) => localStorage.removeItem(key))
  } catch {
    return
  }
}
