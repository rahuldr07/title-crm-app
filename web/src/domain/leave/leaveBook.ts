import { createStore, useStore } from '@/shared/lib/store'
import type { WireBalances, WireCompOff, WireCoverRule, WireEligible, WireLeavePolicy, WireLeaveType, WirePattern, WireRequest } from './leave.api'

export type LeaveSlice = 'types' | 'policy' | 'balances' | 'requests' | 'compOffs' | 'coverRules' | 'patterns'

export interface LeaveCaps {
  request: boolean
  view: boolean
  approve: boolean
  manage: boolean
}

export const NO_LEAVE_CAPS: LeaveCaps = { request: false, view: false, approve: false, manage: false }

export interface LeaveBook {
  server: boolean
  noRecord: boolean
  types: WireLeaveType[]
  policy: WireLeavePolicy | null
  balances: WireBalances | null
  requests: WireRequest[]
  compOffs: WireCompOff[]
  eligible: WireEligible[]
  coverRules: WireCoverRule[]
  patterns: WirePattern[]
  caps: LeaveCaps
  unread: LeaveSlice[]
}

const OFF: LeaveBook = {
  server: false,
  noRecord: false,
  types: [],
  policy: null,
  balances: null,
  requests: [],
  compOffs: [],
  eligible: [],
  coverRules: [],
  patterns: [],
  caps: NO_LEAVE_CAPS,
  unread: [],
}

const store = createStore<LeaveBook>(OFF)

export const useLeaveBook = (): LeaveBook => useStore(store)

export const setServerLeave = (next: Omit<LeaveBook, 'server'>): void => store.set({ server: true, ...next })

export function leaveServerLeave(): void {
  if (store.get().server) store.reset()
}

const KEY: Record<keyof LeaveCaps, string> = { request: 'leave.request', view: 'leave.view', approve: 'leave.approve', manage: 'leave.manage' }

export function leaveRefusal(book: Pick<LeaveBook, 'caps' | 'unread' | 'noRecord'>, doing: string, needs: keyof LeaveCaps, slice?: LeaveSlice): string | null {
  if (!book.caps[needs]) {
    return `${doing} needs the “${KEY[needs]}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`
  }
  if (needs === 'request' && book.noRecord) return `${doing} is off. Your account has no staff record yet, so there is no leave book for it. A company admin can link one under Company, Staff.`
  if (slice && book.unread.includes(slice)) return `${doing} is off. That part of leave could not be read from the server, so changes to it are off. Reload to try again.`
  return null
}
