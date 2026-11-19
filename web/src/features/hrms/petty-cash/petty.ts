import type { PettyConfig, PettyCount, PettyEntry } from '@/data/types'
import type { CsvRow } from '@/shared/lib/csv'
import { daysSince, fmtDate } from '@/shared/lib/format'

export interface LedgerRow extends PettyEntry {
  before: number
  after: number
}

export function pettyLedger(entries: PettyEntry[]): LedgerRow[] {
  let bal = 0
  return [...entries]
    .sort((a, b) => a.d.getTime() - b.d.getTime())
    .map((e) => {
      const before = bal
      bal = e.kind === 'credit' ? bal + e.amt : bal - e.amt
      return { ...e, before, after: bal }
    })
}

export function expectedAt(entries: PettyEntry[], at: Date): number {
  const upto = pettyLedger(entries).filter((e) => e.d <= at)
  return upto[upto.length - 1]?.after ?? 0
}

export const lastCount = (counts: PettyCount[]): PettyCount | null =>
  [...counts].sort((a, b) => b.d.getTime() - a.d.getTime())[0] ?? null

export function countDue(counts: PettyCount[], cfg: PettyConfig): boolean {
  const c = lastCount(counts)
  if (!c) return true
  return daysSince(c.d) >= (cfg.countEvery === 'week' ? 7 : 30)
}

export const unvouched = (entries: PettyEntry[]): PettyEntry[] =>
  entries.filter((e) => e.kind === 'debit' && !e.receipt)

export const overCeiling = (entries: PettyEntry[], cfg: PettyConfig): PettyEntry[] =>
  entries.filter((e) => e.kind === 'debit' && e.amt > cfg.limit)

export const total = (entries: PettyEntry[]): number => entries.reduce((a, e) => a + e.amt, 0)

export const countDrift = (count: PettyCount, entries: PettyEntry[]): number =>
  count.counted - expectedAt(entries, count.d)

export const ledgerCsvRows = (ledger: LedgerRow[]): CsvRow[] => [
  ['Date', 'What for', 'Who', 'Credit', 'Debit', 'Balance before', 'Balance after', 'Voucher', 'Receipt held'],
  ...ledger.map((e) => [
    fmtDate(e.d),
    e.what,
    e.by,
    e.kind === 'credit' ? e.amt : '',
    e.kind === 'debit' ? e.amt : '',
    e.before,
    e.after,
    e.ref,
    e.receipt ? 'yes' : 'no',
  ]),
]

export interface PettyGlance {
  inBox: number
  spentThisMonth: number
  lastCount: Date | null
  short: number | null
}

export function pettyGlance(entries: PettyEntry[], counts: PettyCount[], at: Date): PettyGlance {
  const last = lastCount(counts)
  const month = (d: Date) => d.getFullYear() * 12 + d.getMonth()
  return {
    inBox: pettyLedger(entries).at(-1)?.after ?? 0,
    spentThisMonth: total(entries.filter((e) => e.kind === 'debit' && month(e.d) === month(at))),
    lastCount: last?.d ?? null,
    short: last ? -countDrift(last, entries) : null,
  }
}

export const shortWords = (short: number): string => (short > 0 ? 'Short' : short < 0 ? 'Over' : 'Matched')
