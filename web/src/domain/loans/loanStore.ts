import { askOff } from '@/domain/company/asks'
import { nextId } from '@/shared/lib/ids'
import { LOANEVENTS, LOANPAYMENTS, LOANS } from '@/data/loans'
import { useStore } from '@/shared/lib/store'
import { loanOwners } from './loanOwners'
import { persistedStore } from '@/shared/lib/persisted'
import { MANUAL, isRepaid, loanDeductionsFor, policyCheck, statusAfter, type LoanAction, type Decision } from './loans'
import { personById } from '@/domain/people/roster'
import { monthlyNetOf } from '@/domain/payroll/payroll'
import { structureOf } from '@/domain/payroll/structure'
import { now } from '@/shared/lib/clock'
import type { LoanEvent, LoanKind, LoanPayment, LoanRecord } from '@/data/types'
import { refusal, type Actor } from '@/domain/auth/permissions'
import { inr } from '@/domain/company/money'

const LOAN_DECIDER = 'pricing'

interface Book {
  loans: LoanRecord[]
  payments: LoanPayment[]
  events: LoanEvent[]
}

const store = persistedStore<Book>('loans', { loans: LOANS, payments: LOANPAYMENTS, events: LOANEVENTS })

export const useLoans = (): Book => useStore(store)

export const currentLoans = (): LoanRecord[] => store.get().loans

const publish = () => loanOwners.set(Object.fromEntries(store.get().loans.map((l) => [l.id, l.who])))
publish()
store.subscribe(publish)

export const currentLoanPayments = (): LoanPayment[] => store.get().payments

export interface RequestInput {
  who: string
  kind: LoanKind
  amt: number
  emi: number
  note: string
}

export type Requested = { ok: true; loan: LoanRecord } | { ok: false; why: string }

export function requestLoan(actor: Actor, input: RequestInput): Requested {
  if (input.who !== actor.id) return { ok: false, why: 'A loan or advance is asked for by the person who will repay it.' }
  const off = askOff(input.kind === 'advance' ? 'adv' : 'loan')
  if (off) return { ok: false, why: off }
  const { loans, events } = store.get()
  const person = personById(input.who)
  const policy = person ? policyCheck(input.kind, input.amt, structureOf(person).gross, monthlyNetOf(person), loans.filter((l) => l.who === input.who)) : { ok: false as const, reason: 'There is no staff record to check this request against.' }
  if (!policy.ok) return { ok: false, why: policy.reason }
  const loan: LoanRecord = {
    id: nextId('L', loans.map((l) => l.id)),
    who: input.who,
    kind: input.kind,
    amt: input.amt,
    emi: input.emi,
    paid: 0,
    st: 'requested',
    reqAt: now(),
    note: input.note,
  }
  const event: LoanEvent = {
    id: nextId('E', events.map((e) => e.id)),
    loanId: loan.id,
    at: now(),
    by: input.who,
    action: 'requested',
  }
  store.update((b) => ({ ...b, loans: [...b.loans, loan], events: [...b.events, event] }))
  return { ok: true, loan }
}

const EVENT_ACTION: Record<LoanAction, LoanEvent['action']> = {
  approve: 'approved',
  reject: 'rejected',
  pause: 'paused',
  resume: 'resumed',
}

export function decideLoan(actor: Actor, id: string, action: LoanAction): Decision {
  const actorId = actor.id
  const loan = store.get().loans.find((l) => l.id === id)
  if (!loan) return { ok: false, reason: 'No such loan' }
  const result = statusAfter(loan, action, actorId)
  if (!result.ok) return result
  const refused = refusal(actor, LOAN_DECIDER, 'Deciding a loan or advance')
  if (refused) return { ok: false, reason: refused }

  const patch: Partial<LoanRecord> =
    action === 'approve'
      ? { st: result.st, decidedBy: actorId, decidedAt: now(), takenOn: now() }
      : action === 'reject'
        ? { st: result.st, decidedBy: actorId, decidedAt: now() }
        : { st: result.st }

  store.update((b) => ({
    ...b,
    loans: b.loans.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    events: [
      ...b.events,
      { id: nextId('E', b.events.map((e) => e.id)), loanId: id, at: now(), by: actorId, action: EVENT_ACTION[action] },
    ],
  }))
  return result
}

export interface ApprovedMany {
  approved: string[]
  refused: { id: string; reason: string }[]
}

export function approveLoans(actor: Actor, ids: readonly string[]): ApprovedMany {
  const out: ApprovedMany = { approved: [], refused: [] }
  for (const id of ids) {
    const done = decideLoan(actor, id, 'approve')
    if (done.ok) out.approved.push(id)
    else out.refused.push({ id, reason: done.reason })
  }
  return out
}

export function recoverForRun(actor: Actor, mn: string, personIds: string[]): string | null {
  const refused = refusal(actor, LOAN_DECIDER, 'Recovering loan instalments in a pay run')
  if (refused) return refused
  const { loans, payments, events } = store.get()
  const already = new Set(payments.filter((p) => p.mn === mn).map((p) => p.loanId))
  const newPayments: LoanPayment[] = []
  const newEvents: LoanEvent[] = []

  const updated = loans.map((loan) => {
    if (loan.st !== 'active' || !personIds.includes(loan.who) || already.has(loan.id)) return loan
    const ded = loanDeductionsFor(loan.who, mn, loans, payments).find((d) => d.loan.id === loan.id)
    if (!ded) return loan

    newPayments.push({
      id: nextId('PM', [...payments.map((p) => p.id), ...newPayments.map((p) => p.id)]),
      loanId: loan.id,
      mn,
      amt: ded.amount,
      at: now(),
    })
    const paid = loan.paid + ded.amount
    const next: LoanRecord = isRepaid({ ...loan, paid }) ? { ...loan, paid, st: 'closed' } : { ...loan, paid }
    if (next.st === 'closed') {
      newEvents.push({
        id: nextId('E', [...events.map((e) => e.id), ...newEvents.map((e) => e.id)]),
        loanId: loan.id,
        at: now(),
        by: 'system',
        action: 'closed',
        note: 'Fully repaid',
      })
    }
    return next
  })

  if (!newPayments.length) return null
  store.update((b) => ({
    ...b,
    loans: updated,
    payments: [...b.payments, ...newPayments],
    events: [...b.events, ...newEvents],
  }))
  return null
}


export function recordRepayment(actor: Actor, id: string, amt: number): string | null {
  const refused = refusal(actor, LOAN_DECIDER, 'Recording a loan repayment')
  if (refused) return refused
  const loan = store.get().loans.find((l) => l.id === id)
  if (!loan) return 'No such loan'
  if (loan.st === 'closed' || isRepaid(loan)) return 'This loan is closed. Nothing is left to repay.'
  if (loan.st !== 'active' && loan.st !== 'paused') return 'Only an approved loan is repaid.'
  if (!(amt > 0)) return 'An amount above zero.'
  const left = loan.amt - loan.paid
  if (amt > left) return `Only ${inr(left)} is left on this loan.`
  const paid = loan.paid + amt
  const closes = paid >= loan.amt
  store.update((b) => ({
    ...b,
    loans: b.loans.map((l) => (l.id === id ? { ...l, paid, ...(closes ? { st: 'closed' as const } : {}) } : l)),
    payments: [...b.payments, { id: nextId('PM', b.payments.map((p) => p.id)), loanId: id, mn: MANUAL, amt, at: now() }],
    events: closes
      ? [...b.events, { id: nextId('E', b.events.map((e) => e.id)), loanId: id, at: now(), by: actor.id, action: 'closed' as const, note: 'Repaid outside payroll' }]
      : b.events,
  }))
  return null
}
