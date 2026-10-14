import { createStore, useStore } from '@/shared/lib/store'
import type { WireMine, WireRun } from './payroll.api'

export type PayrollSlice = 'runs' | 'mine'

export interface PayrollCaps {
  view: boolean
  manage: boolean
  approve: boolean
  publish: boolean
  own: boolean
  pay: boolean
}

export const NO_PAYROLL_CAPS: PayrollCaps = { view: false, manage: false, approve: false, publish: false, own: false, pay: false }

export interface PayrollBook {
  server: boolean
  runs: WireRun[]
  mine: WireMine[]
  caps: PayrollCaps
  unread: PayrollSlice[]
}

const OFF: PayrollBook = { server: false, runs: [], mine: [], caps: NO_PAYROLL_CAPS, unread: [] }

const store = createStore<PayrollBook>(OFF)

export const usePayrollBook = (): PayrollBook => useStore(store)

export const setServerPayroll = (next: Omit<PayrollBook, 'server'>): void => store.set({ server: true, ...next })

export function leavePayrollServer(): void {
  if (store.get().server) store.reset()
}

const KEY: Record<keyof PayrollCaps, string> = {
  view: 'payroll.view',
  manage: 'payroll.manage',
  approve: 'payroll.approve',
  publish: 'payroll.publish',
  own: 'payslips.own',
  pay: 'people.pay.view',
}

export function payrollRefusal(book: Pick<PayrollBook, 'caps' | 'unread'>, doing: string, needs: keyof PayrollCaps, slice?: PayrollSlice): string | null {
  if (!book.caps[needs]) {
    return `${doing} needs the “${KEY[needs]}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`
  }
  if (slice && book.unread.includes(slice)) return `${doing} is off. That part of payroll could not be read from the server, so changes to it are off. Reload to try again.`
  return null
}
