import { createStore, useStore } from '@/shared/lib/store'
import type { Invoice } from '@/data/types'

interface Kept {
  issued: Invoice[]
  sent: Record<string, Date>
  paid: Record<string, number>
  received: Record<string, Date>
}

export const invoiceStore = createStore<Kept>({ issued: [], sent: {}, paid: {}, received: {} })

export const useInvoiceStore = (): Kept => useStore(invoiceStore)
