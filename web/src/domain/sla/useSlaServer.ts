import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { now } from '@/shared/lib/clock'
import { fetchProducts } from '@/domain/clients/clients.api'
import {
  addHoliday,
  changeSettings,
  fetchHolidays,
  fetchSettings,
  fetchSplits,
  removeHoliday,
  removeSplit,
  setSplit,
  type SettingsChange,
  type WireShares,
} from './sla.api'
import { budgetFrom, runFrom, splitIdsFrom, tierSplitCount } from './sla.map'
import { leaveServerSla, setServerSla, type SlaCaps } from './slaBook'

const KEY = ['sla']

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

const capsOf = (held: readonly string[]): SlaCaps => ({
  view: held.includes('settings.workflow.view'),
  manage: held.includes('settings.workflow.manage'),
  viewHolidays: held.includes('company.view'),
  manageHolidays: held.includes('company.manage'),
})

export function useSlaServer(): void {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated'
  const caps = capsOf(account?.capabilities ?? [])

  const load = async () => {
    const year = now().getFullYear()
    const [settings, splits, products, thisYear, nextYear] = await Promise.all([
      caps.view ? fetchSettings() : null,
      caps.view ? fetchSplits() : [],
      caps.view ? fetchProducts() : [],
      caps.viewHolidays ? fetchHolidays(year) : [],
      caps.viewHolidays ? fetchHolidays(year + 1) : [],
    ])
    return { settings, splits, products, holidays: [...thisYear, ...nextYear] }
  }

  const sla = useQuery({
    queryKey: [...KEY, caps.view, caps.viewHolidays],
    queryFn: load,
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })

  const { data, error } = sla
  useEffect(() => {
    if (on && data) {
      setServerSla({
        settings: data.settings,
        budget: data.settings ? budgetFrom(data.settings, data.splits, data.products) : null,
        run: data.settings ? runFrom(data.settings.clock_mode) : null,
        splitIds: splitIdsFrom(data.splits, data.products),
        tierSplits: tierSplitCount(data.splits),
        holidays: data.holidays,
        caps,
      })
    } else if (!on || error) {
      leaveServerSla()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, caps.view, caps.manage, caps.viewHolidays, caps.manageHolidays])
}

export function useSlaWrites() {
  const queryClient = useQueryClient()
  const refetch = () => queryClient.invalidateQueries({ queryKey: KEY })

  const attempt = async (work: () => Promise<void>): Promise<string | null> => {
    try {
      await work()
      return null
    } catch (e) {
      return reason(e)
    } finally {
      await refetch()
    }
  }

  return {
    change: (body: SettingsChange) => attempt(async () => void (await changeSettings(body))),
    saveSplit: (productId: string, shares: WireShares) => attempt(async () => void (await setSplit({ product_id: productId, shares }))),
    removeSplit: (id: string) => attempt(async () => void (await removeSplit(id))),
    addHoliday: (day: string, name: string, calendar: 'staff' | 'client') =>
      attempt(async () => void (await addHoliday({ day, name, calendar }))),
    removeHoliday: (id: string) => attempt(async () => void (await removeHoliday(id))),
  }
}
