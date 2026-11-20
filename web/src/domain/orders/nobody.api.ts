import { z } from 'zod/mini'
import { wallNow } from '@/shared/lib/clock'
import { http } from '@/shared/lib/http/client'

const SOON_MS = 4 * 3600_000

export const cannotWait = (by: number | null, at: Date): boolean => by !== null && by - +at <= SOON_MS

const ORDER = ['search', 'search_qc', 'typing', 'typing_qc', 'rts']

const Nobody = z.object({
  total: z.number(),
  rows: z.array(z.object({ id: z.string(), stages: z.array(z.object({ stage: z.string(), status: z.string(), checkpoint_at: z.nullable(z.string()) })) })),
})

export const nobodyKey = (account: { account_id: string; tenant_id: string } | null) => ['assignment', 'nobody', account?.account_id, account?.tenant_id]

export interface ServerNobody {
  orders: number
  urgent: number
  now: ReadonlyMap<string, string>
}

export async function fetchNobody(): Promise<ServerNobody> {
  const list = await http.get('/orders/list?view=nobody&sort=due&dir=asc&limit=100&counts=false', { schema: Nobody })
  const at = wallNow()
  const now = new Map<string, string>()
  let urgent = 0
  for (const row of list.rows) {
    const cur = [...row.stages].sort((a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage)).find((s) => s.status !== 'finished')
    if (!cur) continue
    now.set(row.id, cur.stage)
    if (cannotWait(cur.checkpoint_at ? Date.parse(cur.checkpoint_at) : null, at)) urgent++
  }
  return { orders: list.total, urgent, now }
}
