import { LOAN_POLICY } from '@/domain/loans/loans'
import type { WireLoanSettings } from '@/domain/loans/loans.api'

export interface PolicyDraft {
  advancePct: string
  loanPct: string
  maxMonths: string
  benchmarkPct: string
  exemptBelow: string
  benchmarkNote: string
}

const PERCENT = 'Enter a percentage, for example 50.'

const pctText = (bps: number): string => String(bps / 100)

const percent = (typed: string, most: number): number | null => {
  const t = typed.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const n = Number(t)
  return n >= 0 && n <= most ? Math.round(n * 100) : null
}

export const draftOf = (s: WireLoanSettings): PolicyDraft => ({
  advancePct: pctText(s.advance_bps_of_monthly),
  loanPct: pctText(s.loan_bps_of_monthly),
  maxMonths: String(s.max_months),
  benchmarkPct: pctText(s.benchmark_bps),
  exemptBelow: String(Number(s.perquisite_exempt_below)),
  benchmarkNote: s.benchmark_note,
})

export function bodyOf(d: PolicyDraft): Omit<WireLoanSettings, 'saved'> | string {
  const advance = percent(d.advancePct, 100)
  if (advance === null) return PERCENT
  const loan = percent(d.loanPct, 10000)
  if (loan === null) return PERCENT
  if (!/^\d+$/.test(d.maxMonths.trim()) || Number(d.maxMonths) < 1) return 'Enter the longest repayment in whole months, 1 or more.'
  const benchmark = percent(d.benchmarkPct, 100)
  if (benchmark === null) return PERCENT
  const exempt = d.exemptBelow.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(exempt)) return 'Enter an amount in rupees, for example 20000.'
  return {
    advance_bps_of_monthly: advance,
    loan_bps_of_monthly: loan,
    max_months: Number(d.maxMonths),
    benchmark_bps: benchmark,
    perquisite_exempt_below: Number(exempt).toFixed(2),
    benchmark_note: d.benchmarkNote.trim(),
  }
}

export const seedRows = (): [string, string][] => [
  ['Advance, the most a person can ask for', `${LOAN_POLICY.advancePctOfNet}% of monthly net pay`],
  ['Loan, the most a person can ask for', `${LOAN_POLICY.loanMultipleOfGross} × monthly gross pay`],
]
