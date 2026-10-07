import { PRODUCTS } from '@/data/catalog'
import type { SlaRule } from '@/data/budget'
import type { Client, Product } from '@/data/types'
import { companyStore, type CompanyState, type StatusRow } from '@/domain/company/companyStore'
import { createStore, useStore } from '@/shared/lib/store'
import type { WireProduct, WireRate, WireStatus } from './clients.api'
import { productFrom } from './clients.map'

export interface BookCaps {
  viewClients: boolean
  manageClients: boolean
  viewRates: boolean
  manageRates: boolean
  viewWorkflow: boolean
  manageWorkflow: boolean
}

export interface ServerBook {
  clients: Client[] | null
  sla: SlaRule[] | null
  statuses: StatusRow[] | null
  statusDetail: Record<string, WireStatus>
  products: WireProduct[]
  rates: WireRate[]
  caps: BookCaps
}

interface Book {
  server: boolean
  statusDetail: Record<string, WireStatus>
  products: WireProduct[]
  rates: WireRate[]
  caps: BookCaps
}

const NO_CAPS: BookCaps = {
  viewClients: false,
  manageClients: false,
  viewRates: false,
  manageRates: false,
  viewWorkflow: false,
  manageWorkflow: false,
}

type Seeded = Pick<CompanyState, 'clients' | 'sla' | 'statuses' | 'naming'>

let seeded: Seeded | null = null

const store = createStore<Book>({ server: false, statusDetail: {}, products: [], rates: [], caps: NO_CAPS })

export const useBook = (): Book => useStore(store)

export const currentBook = (): Book => store.get()

export function setServerBook(book: ServerBook): void {
  const { clients, sla, statuses, ...rest } = book
  if (!store.get().server) {
    const held = companyStore.get()
    seeded = { clients: held.clients, sla: held.sla, statuses: held.statuses, naming: held.naming }
  }
  store.set({ server: true, ...rest })
  companyStore.update((prev) => ({
    ...prev,
    clients: clients ?? prev.clients,
    sla: sla ?? prev.sla,
    statuses: statuses ?? prev.statuses,
    naming: statuses
      ? prev.naming.map((r) => {
          const row = statuses.find(([k]) => k === r.status)
          return row ? { ...r, name: row[1][0] } : r
        })
      : prev.naming,
  }))
}

export function leaveServerBook(): void {
  if (!store.get().server) return
  store.reset()
  const back = seeded
  seeded = null
  if (back) companyStore.update((prev) => ({ ...prev, ...back }))
}

export function useProducts(): Product[] {
  const book = useBook()
  return book.server ? book.products.filter((p) => p.active).map(productFrom) : PRODUCTS
}

const DENIED = (doing: string, capability: string) =>
  `${doing} needs the “${capability}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`

export function bookRefusal(capability: keyof BookCaps, name: string, doing: string): string | null {
  return store.get().caps[capability] ? null : DENIED(doing, name)
}
