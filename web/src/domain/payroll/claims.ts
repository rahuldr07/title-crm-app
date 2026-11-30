import { askOff } from '@/domain/company/asks'
import { CLAIMS, PAYMONTHS } from '@/data/hrms'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { nextId } from '@/shared/lib/ids'
import { now } from '@/shared/lib/clock'
import { monthLabel } from '@/shared/lib/format'
import { OWN_REQUEST, decidesOwn, refusal, type Actor, type Saved } from '@/domain/auth/permissions'
import { runClosed, runOf } from './payruns'
import type { Claim } from '@/data/types'

const CLAIM_DECIDER = 'pricing'

const store = persistedStore<Claim[]>('claims', CLAIMS)

export const useClaims = (): Claim[] => useStore(store)
export const currentClaims = (): Claim[] => store.get()

const closed = (mn: string) => runClosed(runOf(mn)?.state)

export const claimMonth = (): string => PAYMONTHS.find((m) => !closed(m)) ?? monthLabel(now())

export const paidClaims = (who: string, mn: string): Claim[] =>
  store.get().filter((c) => c.who === who && c.mn === mn && (c.st === 'approved' || c.st === 'paid'))

export function fileClaim(actor: Actor, who: string, d: { what: string; amt: number; day?: string; order?: string; receipt?: string }): Saved {
  const refused =
    actor.id !== who
      ? 'A claim is filed by the person who spent the money.'
      : askOff('claim')
        ? askOff('claim')
      : !d.what.trim()
        ? 'Say what the money was spent on.'
        : !(d.amt > 0) || !Number.isFinite(d.amt)
          ? 'An amount in rupees above zero.'
          : null
  if (refused) return { id: null, refused }
  const id = nextId('X', store.get().map((c) => c.id))
  const extra = { ...(d.day ? { day: d.day } : {}), ...(d.order?.trim() ? { order: d.order.trim() } : {}), ...(d.receipt?.trim() ? { receipt: d.receipt.trim() } : {}) }
  store.update((list) => [{ id, who, mn: claimMonth(), what: d.what.trim(), amt: Math.round(d.amt), st: 'pending', ...extra }, ...list])
  return { id, refused: null }
}

export function decideClaim(actor: Actor, id: string, st: 'approved' | 'rejected'): string | null {
  const c = store.get().find((x) => x.id === id)
  if (!c) return 'That claim is no longer on file.'
  if (decidesOwn([c.who], actor.id)) return OWN_REQUEST
  const refused = refusal(actor, CLAIM_DECIDER, 'Deciding a reimbursement claim')
  if (refused) return refused
  if (c.st !== 'pending') return 'That claim has already been decided.'
  if (closed(c.mn)) return `${c.mn} payroll is approved, so its claims are settled. Ask for it to be filed again for the next month.`
  store.update((list) => list.map((x) => (x.id === id ? { ...x, st } : x)))
  return null
}
