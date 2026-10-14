import { companyStore, type Budget, type ClockCfg } from '@/domain/company/companyStore'
import { createStore, useStore } from '@/shared/lib/store'
import type { WireHoliday, WireSettings } from './sla.api'

export interface SlaCaps {
  view: boolean
  manage: boolean
  viewHolidays: boolean
  manageHolidays: boolean
}

export type SlaSlice = 'settings' | 'splits' | 'products' | 'holidays'

export interface ServerSla {
  settings: WireSettings | null
  budget: Budget | null
  run: ClockCfg['run'] | null
  splitIds: Record<string, string>
  tierSplits: number
  holidays: WireHoliday[]
  caps: SlaCaps
  unread: SlaSlice[]
}

interface Sla extends ServerSla {
  server: boolean
}

const NO_CAPS: SlaCaps = { view: false, manage: false, viewHolidays: false, manageHolidays: false }

const OFF: Sla = { server: false, settings: null, budget: null, run: null, splitIds: {}, tierSplits: 0, holidays: [], caps: NO_CAPS, unread: [] }

let seeded: { budget: Budget; run: ClockCfg['run'] } | null = null

const store = createStore<Sla>(OFF)

export const useSlaBook = (): Sla => useStore(store)

export function setServerSla(next: ServerSla): void {
  if (!store.get().server) {
    const held = companyStore.get()
    seeded = { budget: held.budget, run: held.clock.run }
  }
  store.set({ server: true, ...next })
  companyStore.update((prev) => ({
    ...prev,
    budget: next.budget ?? prev.budget,
    clock: { ...prev.clock, run: next.run ?? prev.clock.run },
  }))
}

export function leaveServerSla(): void {
  if (!store.get().server) return
  store.reset()
  const back = seeded
  seeded = null
  if (back) companyStore.update((prev) => ({ ...prev, budget: back.budget, clock: { ...prev.clock, run: back.run } }))
}

export const slaRefusal = (capability: keyof SlaCaps, name: string, doing: string): string | null =>
  store.get().caps[capability]
    ? null
    : `${doing} needs the “${name}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`
