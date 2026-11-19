import type { ReactNode } from 'react'
import type { Claim, LoanPayment, LoanRecord } from '@/data/types'
import { hm } from '@/domain/attendance/workingDay'
import { inr, inr2 } from '@/domain/company/money'
import { scheduleFor } from '@/domain/loans/loans'
import type { WireLoan } from '@/domain/loans/loans.api'
import { KIND_LABEL, money } from '@/domain/loans/loans.map'
import { monthName } from '@/domain/payroll/payroll.map'
import type { RequestStatus } from '@/shared/ui/RequestCard'

export type Ask = 'loan' | 'advance'

export const askOf = (v: unknown): Ask | undefined => (v === 'loan' || v === 'advance' ? v : undefined)

export interface ComingRow {
  id: string
  title: string
  detail: string
  amount?: number
  sign?: '+' | '−'
}

export function comingNext({
  month,
  overtimeMins,
  claims,
  instalments,
  unpaidDays,
}: {
  month: string
  overtimeMins: number
  claims: readonly Claim[]
  instalments: readonly { label: string; amount: number }[]
  unpaidDays: number
}): ComingRow[] {
  return [
    ...(overtimeMins > 0 ? [{ id: 'ot', title: 'Overtime approved so far', detail: hm(overtimeMins) }] : []),
    ...claims
      .filter((c) => c.mn === month && c.st !== 'rejected')
      .map((c) => ({ id: `claim:${c.id}`, title: c.st === 'pending' ? 'Claim waiting' : 'Claim approved', detail: c.what, amount: c.amt, sign: '+' as const })),
    ...instalments.map((x, i) => ({ id: `loan:${i}`, title: x.label, detail: '', amount: x.amount, sign: '−' as const })),
    ...(unpaidDays > 0 ? [{ id: 'lop', title: `${unpaidDays} unpaid day${unpaidDays === 1 ? '' : 's'} so far`, detail: '' }] : []),
  ]
}

export const CLAIM_STATUS: Record<Claim['st'], RequestStatus> = {
  pending: { kind: 'r', label: 'Waiting' },
  approved: { kind: 'v', label: 'Approved' },
  paid: { kind: 'v', label: 'Paid' },
  rejected: { kind: 'n', label: 'Declined' },
}

export interface LoanView {
  id: string
  kind: string
  left: string
  taken: string
  paid: number
  amount: number
  facts: [ReactNode, ReactNode][]
  rows: readonly { seq: number; due: string; amount: string; paid: boolean }[]
}

const paidOf = (rows: LoanView['rows'], fallback: string): string => (rows.length ? `${rows.filter((r) => r.paid).length} of ${rows.length}` : fallback)

const factsOf = (each: string, paid: string, paused: boolean, next: string | undefined): LoanView['facts'] => [
  ['Each payslip', each],
  ['Paid', paid],
  ...(paused ? [['Next due', 'Paused'] as [string, string]] : next ? [['Next due', next] as [string, string]] : []),
]

export const loanKind = (kind: Ask): string => KIND_LABEL[kind]

export function seedLoanView(loan: LoanRecord, payments: LoanPayment[]): LoanView {
  const rows = scheduleFor(loan, payments).map((r) => ({ seq: r.seq, due: r.due, amount: inr(r.amount), paid: r.status === 'paid' }))
  return {
    id: loan.id,
    kind: loanKind(loan.kind),
    left: inr(Math.max(0, loan.amt - loan.paid)),
    taken: inr(loan.amt),
    paid: loan.paid,
    amount: loan.amt,
    facts: factsOf(inr(loan.emi), paidOf(rows, inr(loan.paid)), loan.st === 'paused', rows.find((r) => !r.paid)?.due),
    rows,
  }
}

export function wireLoanView(loan: WireLoan, schedule: readonly { seq: number; period: string; amount: string; paid: boolean }[]): LoanView {
  const rows = schedule.map((r) => ({ seq: r.seq, due: monthName(r.period), amount: inr2(money(r.amount)), paid: r.paid }))
  return {
    id: loan.id,
    kind: loanKind(loan.kind),
    left: inr2(money(loan.outstanding)),
    taken: inr2(money(loan.amount)),
    paid: money(loan.recovered),
    amount: money(loan.amount),
    facts: factsOf(inr2(money(loan.emi)), paidOf(rows, inr2(money(loan.recovered))), loan.status === 'paused', rows.find((r) => !r.paid)?.due),
    rows,
  }
}

export function nextMonthKey(key: string): string {
  const [y, m] = key.split('-').map(Number)
  if (!y || !m) return key
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}
