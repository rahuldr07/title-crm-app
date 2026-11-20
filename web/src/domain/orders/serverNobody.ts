import { wallNow } from '@/shared/lib/clock'
import { fetchList } from './ordersList.api'
import { MAX_LIMIT } from './ordersQuery'

const SOON_MS = 4 * 3600_000

export const cannotWait = (by: number | null, at: Date): boolean => by !== null && by - +at <= SOON_MS

const ORDER = ['search', 'search_qc', 'typing', 'typing_qc', 'rts']

export interface ServerNobody {
  orders: number
  urgent: number
  now: ReadonlyMap<string, string>
}

export async function fetchNobody(): Promise<ServerNobody> {
  const list = await fetchList(new URLSearchParams({ view: 'nobody', sort: 'due', dir: 'asc', limit: String(MAX_LIMIT), counts: 'false' }))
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
