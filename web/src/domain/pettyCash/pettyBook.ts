import { createStore, useStore } from '@/shared/lib/store'
import type { WireBox, WireCount, WireLedgerRow } from './petty.api'

export type PettySlice = 'boxes' | 'ledger' | 'counts'

export interface PettyCaps {
  view: boolean
  record: boolean
  count: boolean
  manage: boolean
}

export const NO_PETTY_CAPS: PettyCaps = { view: false, record: false, count: false, manage: false }

export interface PettyBook {
  server: boolean
  boxes: WireBox[]
  ledger: WireLedgerRow[]
  counts: WireCount[]
  caps: PettyCaps
  unread: PettySlice[]
}

const OFF: PettyBook = { server: false, boxes: [], ledger: [], counts: [], caps: NO_PETTY_CAPS, unread: [] }

const store = createStore<PettyBook>(OFF)

export const usePettyBook = (): PettyBook => useStore(store)

export const setServerPetty = (next: Omit<PettyBook, 'server'>): void => store.set({ server: true, ...next })

export function leaveServerPetty(): void {
  if (store.get().server) store.reset()
}

const KEY: Record<keyof PettyCaps, string> = { view: 'petty_cash.view', record: 'petty_cash.record', count: 'petty_cash.count', manage: 'petty_cash.manage' }

export function pettyRefusal(book: Pick<PettyBook, 'caps' | 'unread'>, doing: string, needs: keyof PettyCaps, slice?: PettySlice): string | null {
  if (!book.caps[needs]) {
    return `${doing} needs the “${KEY[needs]}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`
  }
  if (slice && book.unread.includes(slice)) return `${doing} is off. That part of petty cash could not be read from the server. Reload to try again.`
  return null
}
