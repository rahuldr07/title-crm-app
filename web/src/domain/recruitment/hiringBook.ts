import { createStore, useStore } from '@/shared/lib/store'
import type { WireCandidate, WireOpening } from './hiring.api'
import { deniedByServer } from '@/domain/auth/capWords'

export type HiringSlice = 'openings' | 'candidates'

export interface HiringCaps {
  view: boolean
  manage: boolean
  people: boolean
}

const NO_HIRING_CAPS: HiringCaps = { view: false, manage: false, people: false }

export interface HiringBook {
  server: boolean
  openings: WireOpening[]
  candidates: WireCandidate[]
  caps: HiringCaps
  unread: HiringSlice[]
}

const OFF: HiringBook = { server: false, openings: [], candidates: [], caps: NO_HIRING_CAPS, unread: [] }

const store = createStore<HiringBook>(OFF)

export const useHiringBook = (): HiringBook => useStore(store)

export const setServerHiring = (next: Omit<HiringBook, 'server'>): void => store.set({ server: true, ...next })

export function leaveServerHiring(): void {
  if (store.get().server) store.reset()
}

const KEY: Record<keyof HiringCaps, string> = { view: 'recruitment.view', manage: 'recruitment.manage', people: 'people.manage' }

export function hiringRefusal(book: Pick<HiringBook, 'caps' | 'unread'>, doing: string, needs: keyof HiringCaps, slice?: HiringSlice): string | null {
  if (!book.caps[needs]) {
    return deniedByServer(doing, KEY[needs])
  }
  if (slice && book.unread.includes(slice)) return `${doing} is off. That part of recruitment could not be read from the server. Reload to try again.`
  return null
}
