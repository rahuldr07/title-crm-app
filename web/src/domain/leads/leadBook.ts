import { createStore, useStore } from '@/shared/lib/store'
import type { WireLead, WireLeadSettings } from './leads.api'

export interface LeadCaps {
  view: boolean
  manage: boolean
  clients: boolean
  priced: boolean
}

export type LeadSlice = 'leads' | 'followUps' | 'settings'

interface Book {
  server: boolean
  leads: WireLead[]
  followUps: number | null
  settings: WireLeadSettings | null
  caps: LeadCaps
  unread: LeadSlice[]
}

const OFF: Book = { server: false, leads: [], followUps: null, settings: null, caps: { view: false, manage: false, clients: false, priced: false }, unread: [] }

const store = createStore<Book>(OFF)

export const useLeadBook = (): Book => useStore(store)

export const currentLeadBook = (): Book => store.get()

export const setServerLeads = (next: Omit<Book, 'server'>): void => store.set({ server: true, ...next })

export function leaveServerLeads(): void {
  if (store.get().server) store.reset()
}

const DENIED = (doing: string, capability: string) =>
  `${doing} needs the “${capability}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`

export function leadRefusal(book: Pick<Book, 'server' | 'caps' | 'unread'>, doing: string, extra?: 'clients'): string | null {
  if (!book.caps.manage) return DENIED(doing, 'leads.manage')
  if (extra === 'clients' && !book.caps.clients) return DENIED(doing, 'clients.manage')
  if (book.server && book.unread.includes('leads')) return `${doing} is off. The leads could not be read from the server, so changes here are off. Reload to try again.`
  return null
}
