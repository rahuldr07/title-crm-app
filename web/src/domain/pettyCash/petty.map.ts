import type { WireBox, WireLedgerRow } from './petty.api'

export const num = (v: string): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export const sumCents = (values: readonly string[]): number => values.reduce((a, v) => a + Math.round(num(v) * 100), 0) / 100

export const spentWithin = (rows: readonly WireLedgerRow[], since: string): WireLedgerRow[] => rows.filter((r) => r.kind === 'debit' && r.occurred_on >= since)

export const unvouched = (rows: readonly WireLedgerRow[]): WireLedgerRow[] => rows.filter((r) => r.kind === 'debit' && !r.receipt)

export const overCeiling = (rows: readonly WireLedgerRow[], box: Pick<WireBox, 'entry_limit'>): WireLedgerRow[] => rows.filter((r) => r.kind === 'debit' && num(r.amount) > num(box.entry_limit))

export const amountProblem = (v: string): string | null => {
  const n = Number(v)
  if (!v.trim() || !Number.isFinite(n) || n <= 0) return 'Enter an amount above zero.'
  if (Math.round(n * 100) / 100 !== n) return 'Use at most two decimals.'
  return null
}

export const money = (v: string): string => Number(v).toFixed(2)
