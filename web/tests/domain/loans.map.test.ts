import { describe, expect, it } from 'vitest'
import { DECIDED, eventLabel, movesFor, termsBody, termsProblem, totalOutstanding } from '@/domain/loans/loans.map'
import type { WireLoan } from '@/domain/loans/loans.api'

const loan = (over: Partial<WireLoan>): WireLoan => ({
  id: 'l1',
  staff_member_id: 's1',
  staff_name: 'Asha',
  kind: 'loan',
  amount: '10000.00',
  emi: '2000.00',
  recovered: '0.00',
  outstanding: '10000.00',
  status: 'requested',
  note: '',
  requested_at: '2026-10-01T00:00:00Z',
  decided_at: null,
  decided_by_id: null,
  decision_note: null,
  taken_on: null,
  can_decide: false,
  ...over,
})

describe('loan terms', () => {
  it('refuses an instalment above the amount', () => {
    expect(termsProblem({ amount: '100', emi: '200' })).toMatch(/cannot be more/)
  })
  it('formats money with two decimals', () => {
    expect(termsBody('loan', '1000', '250.5')).toEqual({ kind: 'loan', amount: '1000.00', emi: '250.50' })
  })
})

describe('loan moves', () => {
  it('offers approve only where the server allows the decision', () => {
    expect(movesFor(loan({ can_decide: true }), false, false)).toEqual(['approve', 'reject'])
    expect(movesFor(loan({}), false, false)).toEqual([])
  })
  it('lets the borrower withdraw a request', () => {
    expect(movesFor(loan({}), false, true)).toEqual(['cancel'])
  })
  it('sums only open loans', () => {
    expect(totalOutstanding([loan({ status: 'active', outstanding: '100.10' }), loan({ status: 'paused', outstanding: '0.20' }), loan({ status: 'closed', outstanding: '50' })])).toBe(100.3)
  })
})

describe('loan wording', () => {
  it('spells every decision and event in words', () => {
    expect(DECIDED.reject).toBe('rejected')
    expect(DECIDED.cancel).toBe('withdrawn')
    expect(eventLabel('cancelled')).toBe('Withdrawn')
    expect(eventLabel('requested')).toBe('Requested')
    expect(eventLabel('made_up')).toBe('Updated')
  })
})
