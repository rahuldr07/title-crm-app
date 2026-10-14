import { createStore, useStore } from '@/shared/lib/store'
import type { WireAlert, WireBadges, WireDashboard } from './reports.api'

export type ReportSlice = 'dashboard' | 'alerts' | 'badges'

export interface ReportCaps {
  dashboard: boolean
  orders: boolean
  badges: boolean
  priced: boolean
}

interface Book {
  server: boolean
  loading: boolean
  dashboard: WireDashboard | null
  alerts: WireAlert[]
  badges: WireBadges | null
  caps: ReportCaps
  unread: ReportSlice[]
}

const NO_CAPS: ReportCaps = { dashboard: false, orders: false, badges: false, priced: false }

const OFF: Book = { server: false, loading: false, dashboard: null, alerts: [], badges: null, caps: NO_CAPS, unread: [] }

const store = createStore<Book>(OFF)

export const useReportsBook = (): Book => useStore(store)

export const currentReportsBook = (): Book => store.get()

export const setServerReports = (next: Omit<Book, 'server'>): void => store.set({ server: true, ...next })

export function leaveServerReports(): void {
  if (store.get().server) store.reset()
}
