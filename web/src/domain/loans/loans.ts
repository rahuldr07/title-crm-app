import { now } from '@/shared/lib/clock'
import { MONTHS, monthLabel } from '@/shared/lib/format'
import type { LoanEvent, LoanKind, LoanPayment, LoanRecord, LoanStatus } from '@/data/types'

const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1)

export const nextPayrollMonth = (closed: (mn: string) => boolean, at: Date = now()): string =>
  closed(monthLabel(addMonths(at, 0))) ? monthLabel(addMonths(at, 1)) : monthLabel(addMonths(at, 0))

export const outstanding = (loan: LoanRecord): number => Math.max(0, loan.amt - loan.paid)

export const loanProgress = (l: Pick<LoanRecord, 'amt' | 'paid' | 'emi'>) => {
  const left = Math.max(0, l.amt - l.paid)
  return { pct: l.amt ? Math.round((Math.min(l.paid, l.amt) / l.amt) * 100) : 0, left, instalments: l.emi > 0 ? Math.ceil(left / l.emi) : 0 }
}

export const isRepaid = (loan: LoanRecord): boolean => loan.paid >= loan.amt

export const openLoansFor = (personId: string, loans: LoanRecord[]): LoanRecord[] =>
  loans.filter((l) => l.who === personId && (l.st === 'active' || l.st === 'paused'))

export interface LoanDeduction {
  loan: LoanRecord
  amount: number
}

const monthIndex = (d: Date) => d.getFullYear() * 12 + d.getMonth()

const payMonthIndex = (mn: string): number => {
  const [mon, yr] = mn.split(' ')
  const m = MONTHS.indexOf(mon ?? '')
  return m < 0 || !yr ? NaN : Number(yr) * 12 + m
}

const dueIn = (loan: LoanRecord, mn: string): boolean => {
  const month = payMonthIndex(mn)
  return !loan.takenOn || !Number.isFinite(month) || monthIndex(loan.takenOn) < month
}

export function loanDeductionsFor(
  personId: string,
  mn: string,
  loans: LoanRecord[],
  payments: LoanPayment[],
  settled = false,
): LoanDeduction[] {
  const byId = new Map(loans.map((l) => [l.id, l] as const))
  const recorded = payments.flatMap((p) => {
    if (p.mn !== mn) return []
    const loan = byId.get(p.loanId)
    if (!loan || loan.who !== personId) return []
    return [{ loan, amount: p.amt }]
  })
  if (settled) return recorded
  const paidThisMonth = new Set(recorded.map((d) => d.loan.id))
  const live = loans
    .filter((l) => l.who === personId && l.st === 'active' && !paidThisMonth.has(l.id) && dueIn(l, mn))
    .map((l) => ({ loan: l, amount: Math.min(l.emi, outstanding(l)) }))
    .filter((d) => d.amount > 0)
  return [...recorded, ...live]
}

export type LoanAction = 'approve' | 'reject' | 'pause' | 'resume'

export type Decision = { ok: true; st: LoanStatus } | { ok: false; reason: string }

const VALID_FROM: Record<LoanAction, { from: LoanStatus; to: LoanStatus }> = {
  approve: { from: 'requested', to: 'active' },
  reject: { from: 'requested', to: 'rejected' },
  pause: { from: 'active', to: 'paused' },
  resume: { from: 'paused', to: 'active' },
}

export function statusAfter(loan: LoanRecord, action: LoanAction, actorId: string): Decision {
  if ((action === 'approve' || action === 'reject') && actorId === loan.who) {
    return { ok: false, reason: 'You cannot decide your own request' }
  }
  const rule = VALID_FROM[action]
  if (loan.st !== rule.from) {
    return { ok: false, reason: `Cannot ${action} a ${loan.kind} that is ${loan.st}` }
  }
  return { ok: true, st: rule.to }
}

export const LOAN_POLICY = { advancePctOfNet: 50, loanMultipleOfGross: 2 } as const

export const advanceLimit = (monthlyNet: number): number => Math.floor((monthlyNet * LOAN_POLICY.advancePctOfNet) / 100)

export type PolicyResult = { ok: true } | { ok: false; reason: string }

export function policyCheck(
  kind: LoanKind,
  amount: number,
  monthlyGross: number,
  monthlyNet: number,
  existingForPerson: LoanRecord[],
): PolicyResult {
  const live = existingForPerson.filter((l) => l.st === 'requested' || l.st === 'active' || l.st === 'paused')
  if (live.some((l) => l.kind === kind)) {
    return {
      ok: false,
      reason: `You already have ${kind === 'loan' ? 'a staff loan' : 'a salary advance'} open. One of each at a time.`,
    }
  }
  if (kind === 'advance' && amount > monthlyNet * (LOAN_POLICY.advancePctOfNet / 100)) {
    return { ok: false, reason: `Advances are capped at ${LOAN_POLICY.advancePctOfNet}% of monthly net pay` }
  }
  if (kind === 'loan' && amount > monthlyGross * LOAN_POLICY.loanMultipleOfGross) {
    return { ok: false, reason: `Staff loans are capped at ${LOAN_POLICY.loanMultipleOfGross}× monthly gross pay` }
  }
  return { ok: true }
}

export interface ScheduleRow {
  seq: number
  on: Date
  due: string
  amount: number
  status: 'paid' | 'due' | 'upcoming'
  paidOn?: Date
  mn?: string
}

export const MANUAL = 'manual'

export function scheduleFor(loan: LoanRecord, payments: LoanPayment[]): ScheduleRow[] {
  if (!loan.takenOn || loan.emi <= 0) return []
  const mine = payments.filter((p) => p.loanId === loan.id)
  const payroll = mine.filter((p) => p.mn !== MANUAL).sort((a, b) => a.at.getTime() - b.at.getTime())
  const slot = (i: number) => {
    const on = addMonths(loan.takenOn ?? now(), i + 1)
    return { seq: i + 1, on, due: monthLabel(on) }
  }
  const rows: ScheduleRow[] = payroll.map((p, i) => ({ ...slot(i), amount: p.amt, status: 'paid', paidOn: p.at, mn: p.mn }))
  let left = Math.max(0, loan.amt - mine.reduce((a, p) => a + p.amt, 0))
  for (let i = payroll.length; left > 0; i++) {
    const amount = Math.min(loan.emi, left)
    rows.push({ ...slot(i), amount, status: i === payroll.length ? 'due' : 'upcoming' })
    left -= amount
  }
  return rows
}

export const recoveredInMonth = (payments: LoanPayment[], mn: string): number =>
  payments.filter((p) => p.mn === mn).reduce((a, p) => a + p.amt, 0)

export function activityFor(
  loanId: string,
  events: LoanEvent[],
  payments: LoanPayment[],
): { at: Date; kind: 'event' | 'payment'; event?: LoanEvent; payment?: LoanPayment }[] {
  const es = events.filter((e) => e.loanId === loanId).map((e) => ({ at: e.at, kind: 'event' as const, event: e }))
  const ps = payments
    .filter((p) => p.loanId === loanId)
    .map((p) => ({ at: p.at, kind: 'payment' as const, payment: p }))
  return [...es, ...ps].sort((a, b) => b.at.getTime() - a.at.getTime())
}
