import { createStore, useStore } from '@/shared/lib/store'
import type { Invoice } from '@/data/types'

interface Kept {
  issued: Invoice[]
  sent: Record<string, Date>
  paid: Record<string, number>
}

export const invoiceStore = createStore<Kept>({ issued: [], sent: {}, paid: {} })

export const useInvoiceStore = (): Kept => useStore(invoiceStore)
