import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { now } from '@/shared/lib/clock'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { fetchProducts, type WireProduct } from '@/domain/clients/clients.api'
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
  type WireHoliday,
  type WireSettings,
  type WireShares,
  type WireSplit,
} from './sla.api'
import { budgetFrom, holidayYears, runFrom, splitIdsFrom, tierSplitCount, toggleWeekday } from './sla.map'
import { leaveServerSla, setServerSla, type SlaCaps, type SlaSlice } from './slaBook'

const KEY = ['sla']

const queue = createWriteQueue()

export const useSlaWritesPending = queue.usePending

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

const capsOf = (held: readonly string[]): SlaCaps => ({
  view: held.includes('settings.workflow.view'),
  manage: held.includes('settings.workflow.manage'),
  viewHolidays: held.includes('company.view'),
  manageHolidays: held.includes('company.manage'),
})

interface Loaded {
  settings: WireSettings | null
  splits: WireSplit[]
  products: WireProduct[]
  holidays: WireHoliday[]
  unread: SlaSlice[]
}

type Read<T> = { ok: true; value: T } | { ok: false }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const }),
  )

export function useSlaServer(): void {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated'
  const held = account?.capabilities ?? []
  const caps = capsOf(held)
  const viewClients = held.includes('clients.view')

  const load = async (): Promise<Loaded> => {
    const years = holidayYears(now().getFullYear())
    const [settings, splits, products, ...holidays] = await Promise.all([
      caps.view ? read(fetchSettings()) : null,
      caps.view ? read(fetchSplits()) : null,
      caps.view && viewClients ? read(fetchProducts()) : null,
      ...years.map((y) => (caps.viewHolidays ? read(fetchHolidays(y)) : null)),
    ])
    const unread: SlaSlice[] = []
    if (settings && !settings.ok) unread.push('settings')
    if (splits && !splits.ok) unread.push('splits')
    if (products && !products.ok) unread.push('products')
    if (holidays.some((h) => h && !h.ok)) unread.push('holidays')
    return {
      settings: settings?.ok ? settings.value : null,
      splits: splits?.ok ? splits.value : [],
      products: products?.ok ? products.value : [],
      holidays: holidays.flatMap((h) => (h?.ok ? h.value : [])),
      unread,
    }
  }

  const sla = useQuery({
    queryKey: [...KEY, account?.account_id, account?.tenant_id, caps.view, caps.viewHolidays, viewClients],
    queryFn: load,
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })

  const { data, error, isPending } = sla
  useEffect(() => {
    if (on && data) {
      const usable = data.settings !== null && !data.unread.includes('splits') && !(viewClients && data.unread.includes('products'))
      const settings = usable ? data.settings : null
      setServerSla({
        settings,
        budget: settings ? budgetFrom(settings, data.splits, data.products) : null,
        run: settings ? runFrom(settings.clock_mode) : null,
        splitIds: splitIdsFrom(data.splits, data.products),
        tierSplits: tierSplitCount(data.splits),
        holidays: data.unread.includes('holidays') ? [] : data.holidays,
        caps,
        unread: data.unread,
      })
    } else if (!on || error || isPending) {
      leaveServerSla()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, viewClients, caps.view, caps.manage, caps.viewHolidays, caps.manageHolidays])
}

export function useSlaWrites() {
  const queryClient = useQueryClient()
  const refetch = () => queryClient.invalidateQueries({ queryKey: KEY })
  const latest = (): Loaded | undefined => queryClient.getQueriesData<Loaded>({ queryKey: KEY })[0]?.[1]

  const attempt = (work: () => Promise<void>): Promise<string | null> =>
    queue.run(async () => {
      try {
        await work()
        return null
      } catch (e) {
        return reason(e)
      } finally {
        await refetch()
      }
    })

  return {
    change: (body: SettingsChange) => attempt(async () => void (await changeSettings(body))),
    setWeekday: (day: number, on: boolean) =>
      attempt(async () => {
        const days = toggleWeekday(latest()?.settings?.business_weekdays ?? [], day, on)
        if (!days.length) throw new AppError('validation', 'The clock needs at least one working day.')
        await changeSettings({ business_weekdays: days })
      }),
    saveSplit: (productId: string, shares: WireShares) => attempt(async () => void (await setSplit({ product_id: productId, shares }))),
    removeSplit: (id: string) => attempt(async () => void (await removeSplit(id))),
    addHoliday: (day: string, name: string, calendar: 'staff' | 'client') =>
      attempt(async () => void (await addHoliday({ day, name, calendar }))),
    removeHoliday: (id: string) => attempt(async () => void (await removeHoliday(id))),
  }
}
