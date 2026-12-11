import type { OrderParties } from '@/domain/orders/orders'

export type DetailKey = 'pr' | 'bw' | 'ef' | 'oe' | 'pi' | 'la' | 'ad' | 'nr' | 'vs' | 'ld'

export type DetailValues = Record<DetailKey, string>

export const DETAIL_KEYS: readonly DetailKey[] = ['pr', 'bw', 'ef', 'oe', 'pi', 'la', 'ad', 'nr', 'vs', 'ld']

export const detailValues = (pr: string, p: OrderParties): DetailValues => ({
  pr,
  bw: p.borrower,
  ef: p.effective,
  oe: p.priorEffective,
  pi: p.parcel,
  la: p.loanAmount,
  ad: p.address,
  nr: p.namesRun,
  vs: p.vesting,
  ld: p.legal,
})

export const changedKeys = (before: DetailValues, now: DetailValues): DetailKey[] =>
  DETAIL_KEYS.filter((k) => now[k].trim() !== before[k].trim())

export const shown = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null)
