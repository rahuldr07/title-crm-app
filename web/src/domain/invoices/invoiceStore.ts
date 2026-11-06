import { INVOICES } from '@/data/business'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import type { Invoice } from '@/data/types'

export interface Payment {
  inv: string
  amt: number
  on: Date
  ref: string
}

interface Kept {
  issued: Invoice[]
  sent: Record<string, Date>
  payments: Payment[]
}

export const invoiceStore = persistedStore<Kept>('invoices', { issued: [], sent: {}, payments: [] }, { from: INVOICES })

export const useInvoiceStore = (): Kept => useStore(invoiceStore)
