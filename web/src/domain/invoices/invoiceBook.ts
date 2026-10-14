import { createStore, useStore } from '@/shared/lib/store'

export interface InvoiceCaps {
  view: boolean
  manage: boolean
  record: boolean
  priced: boolean
}

export type InvoiceSlice = 'invoices' | 'unbilled' | 'matrix'

interface Book {
  server: boolean
  caps: InvoiceCaps
  unread: InvoiceSlice[]
}

const NO_INVOICE_CAPS: InvoiceCaps = { view: false, manage: false, record: false, priced: false }

const store = createStore<Book>({ server: false, caps: NO_INVOICE_CAPS, unread: [] })

export const useInvoiceBook = (): Book => useStore(store)

export const setServerInvoices = (next: Omit<Book, 'server'>): void => store.set({ server: true, ...next })

export function leaveServerInvoices(): void {
  if (store.get().server) store.reset()
}

const DENIED = (doing: string, capability: string) =>
  `${doing} needs the “${capability}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`

const KEYS: Record<'manage' | 'record', string> = { manage: 'invoices.manage', record: 'payments.record' }

export function invoiceRefusal(book: Pick<Book, 'server' | 'caps' | 'unread'>, capability: 'manage' | 'record', doing: string): string | null {
  if (!book.caps.priced) return DENIED(doing, 'pricing')
  if (!book.caps[capability]) return DENIED(doing, KEYS[capability])
  if (book.server && book.unread.includes('invoices')) return `${doing} is off. The invoices could not be read from the server, so changes here are off. Reload to try again.`
  return null
}
