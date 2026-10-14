import { createStore, useStore } from '@/shared/lib/store'
import type { WireLoan, WireLoanSettings } from './loans.api'

export type LoanSlice = 'loans' | 'settings'

export interface LoanCaps {
  request: boolean
  view: boolean
  approve: boolean
  manage: boolean
}

export const NO_LOAN_CAPS: LoanCaps = { request: false, view: false, approve: false, manage: false }

export interface LoansBook {
  server: boolean
  noRecord: boolean
  loans: WireLoan[]
  settings: WireLoanSettings | null
  caps: LoanCaps
  unread: LoanSlice[]
}

const OFF: LoansBook = { server: false, noRecord: false, loans: [], settings: null, caps: NO_LOAN_CAPS, unread: [] }

const store = createStore<LoansBook>(OFF)

export const useLoansBook = (): LoansBook => useStore(store)

export const setServerLoans = (next: Omit<LoansBook, 'server'>): void => store.set({ server: true, ...next })

export function leaveServerLoans(): void {
  if (store.get().server) store.reset()
}

const KEY: Record<keyof LoanCaps, string> = { request: 'loans.request', view: 'loans.view', approve: 'loans.approve', manage: 'loans.manage' }

export function loanRefusal(book: Pick<LoansBook, 'caps' | 'unread' | 'noRecord'>, doing: string, needs: keyof LoanCaps, slice?: LoanSlice): string | null {
  if (!book.caps[needs]) {
    return `${doing} needs the “${KEY[needs]}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`
  }
  if (needs === 'request' && book.noRecord) return `${doing} is off. Your account has no staff record yet, so it has no loans. A company admin can link one under Company, Staff.`
  if (slice && book.unread.includes(slice)) return `${doing} is off. That part of loans could not be read from the server. Reload to try again.`
  return null
}
