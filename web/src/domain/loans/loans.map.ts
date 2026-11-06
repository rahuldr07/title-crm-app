import type { ChipKind } from '@/data/types'
import type { LoanKindCode, LoanMove, LoanStatusCode, LoanTerms, WireLoan } from './loans.api'

export const KIND_LABEL: Record<LoanKindCode, string> = { loan: 'Staff loan', advance: 'Salary advance' }

export const STATUS_LABEL: Record<LoanStatusCode, [label: string, kind: ChipKind]> = {
  requested: ['Requested', 'r'],
  active: ['Active', 'v'],
  paused: ['Paused', 'n'],
  rejected: ['Declined', 'd'],
  cancelled: ['Cancelled', 'n'],
  closed: ['Closed', 'n'],
}

export const money = (v: string): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

const isOpen = (l: Pick<WireLoan, 'status'>): boolean => l.status === 'active' || l.status === 'paused'

export const totalOutstanding = (loans: readonly WireLoan[]): number => loans.filter(isOpen).reduce((a, l) => a + Math.round(money(l.outstanding) * 100), 0) / 100

const MOVES_FOR: Record<LoanStatusCode, readonly LoanMove[]> = {
  requested: ['approve', 'reject'],
  active: ['pause'],
  paused: ['resume'],
  rejected: [],
  cancelled: [],
  closed: [],
}

export const MOVE_LABEL: Record<LoanMove, string> = { approve: 'Approve', reject: 'Decline', pause: 'Pause', resume: 'Resume', cancel: 'Withdraw' }

export function movesFor(loan: WireLoan, mayManage: boolean, mine: boolean): LoanMove[] {
  const out: LoanMove[] = []
  for (const m of MOVES_FOR[loan.status]) {
    if (m === 'approve' || m === 'reject') {
      if (loan.can_decide) out.push(m)
    } else if (mayManage) out.push(m)
  }
  if (loan.status === 'requested' && mine) out.push('cancel')
  return out
}

export const termsProblem = (t: { amount: string; emi: string }): string | null => {
  const a = Number(t.amount)
  const e = Number(t.emi)
  if (!t.amount.trim() || !Number.isFinite(a) || a <= 0) return 'Enter the amount you need.'
  if (!t.emi.trim() || !Number.isFinite(e) || e <= 0) return 'Enter the monthly instalment.'
  if (e > a) return 'The instalment cannot be more than the amount.'
  return null
}

export const termsBody = (kind: LoanKindCode, amount: string, emi: string): LoanTerms => ({ kind, amount: Number(amount).toFixed(2), emi: Number(emi).toFixed(2) })

const EVENT_LABEL: Record<string, string> = {
  requested: 'Requested',
  approved: 'Approved',
  rejected: 'Declined',
  paused: 'Paused',
  resumed: 'Resumed',
  cancelled: 'Withdrawn',
  closed: 'Closed',
}

export const eventLabel = (action: string): string => EVENT_LABEL[action] ?? 'Updated'

export const DECIDED: Record<LoanMove, string> = { approve: 'approved', reject: 'declined', pause: 'paused', resume: 'resumed', cancel: 'withdrawn' }
