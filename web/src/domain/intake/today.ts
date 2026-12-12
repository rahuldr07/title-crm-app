import { etWall } from '@/domain/orders/orders.map'
import { now, wallNow } from '@/shared/lib/clock'
import type { WireDraft } from './intake.api'

export const REASON_WORDS: Record<string, string> = {
  kind: 'Not a new order',
  client: 'Client not matched',
  product: 'Product not read',
  county: 'County not read',
  address: 'Address not read',
  to_check: 'Details to check',
  duplicate: 'Looks like an open order',
  claude: 'Not checked by Claude',
  claude_disagreed: 'Claude and the rules disagree',
  several: 'One of several orders',
  dmarc: 'Sender not verified',
  forwarded: 'Matched from a forwarded mail',
  alias_unverified: 'Client found through a learned address',
  not_in_latest_reading: 'Not in the latest reading',
  touched: 'Changed by a person',
  off: 'Client not switched on',
  paused: 'Automatic orders paused',
  not_ready: 'Held back when the order was due',
  refused: 'Refused when the order was made',
  problem: 'Mail could not be read',
}

const skippedAs = (code: string): string => (code === 'intake.duplicate_order' ? 'duplicate' : code.includes('.') ? 'refused' : code)

export function todayOf(waiting: readonly WireDraft[], created: readonly WireDraft[], server: boolean, paused: boolean): { automatic: number; waiting: number; reasons: (readonly [string, number])[] } {
  const key = (d: Date) => d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate()
  const day = (iso: string) => key(server ? etWall(iso) : new Date(iso))
  const today = key(server ? etWall(wallNow().toISOString()) : now())
  const counts = new Map<string, number>()
  for (const d of waiting) {
    if (day(d.message.received_at) !== today) continue
    const held = server && d.problem ? ['problem'] : d.reasons?.length ? d.reasons : server && d.reasons ? [paused ? 'paused' : skippedAs(d.skipped ?? 'off')] : []
    for (const r of held) counts.set(r, (counts.get(r) ?? 0) + 1)
  }
  const word = (r: string) => REASON_WORDS[r] ?? r
  return {
    automatic: created.filter((d) => d.automatic && day(d.decided_at ?? d.created_at) === today).length,
    waiting: waiting.filter((d) => day(d.message.received_at) === today).length,
    reasons: [...counts].sort((a, b) => b[1] - a[1] || word(a[0]).localeCompare(word(b[0]))),
  }
}
