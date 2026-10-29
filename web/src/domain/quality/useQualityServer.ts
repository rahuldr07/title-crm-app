import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import {
  fetchQualityClients,
  fetchQualityDepartments,
  fetchQualityEntries,
  fetchQualityPeople,
  fetchQualitySettings,
  fetchRatings,
  rateOrder,
  type RatingBody,
  type Window,
} from './quality.api'
import { DEFAULT_DEFECT_AT, entryFrom, figuresFrom } from './quality.map'

const queue = createWriteQueue()

export const useRatingWritesPending = queue.usePending

export interface QualityCaps {
  rate: boolean
  rateOwn: boolean
  own: boolean
  view: boolean
  viewSettings: boolean
}

export function useQualityCaps(): QualityCaps {
  const { account } = useSession()
  const held = account?.capabilities ?? []
  return {
    rate: held.includes('quality.rate'),
    rateOwn: held.includes('quality.rate.own'),
    own: held.includes('quality.own'),
    view: held.includes('quality.view'),
    viewSettings: held.includes('settings.workflow.view'),
  }
}

export function useQualitySettings(): { defectAt: number; required: boolean | null; read: boolean } {
  const { account, authState } = useSession()
  const caps = useQualityCaps()
  const on = account !== null && authState === 'authenticated' && caps.viewSettings
  const q = useQuery({
    queryKey: ['quality', 'settings', account?.account_id, account?.tenant_id],
    queryFn: fetchQualitySettings,
    enabled: on,
    retry: false,
    staleTime: 60_000,
  })
  return { defectAt: q.data?.defect_threshold ?? DEFAULT_DEFECT_AT, required: q.data?.rating_required ?? null, read: !!q.data }
}

export function useOrderRatings(uuid: string | undefined) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && !!uuid
  return useQuery({
    queryKey: ['quality', 'order', account?.account_id, account?.tenant_id, uuid],
    queryFn: () => fetchRatings(uuid ?? ''),
    enabled: on,
    retry: false,
    staleTime: 15_000,
  })
}

export function useRateOrder() {
  const queryClient = useQueryClient()
  return (orderUuid: string, body: RatingBody): Promise<string | null> =>
    queue.run(async () => {
      try {
        await rateOrder(orderUuid, body)
        return null
      } catch (e) {
        return e instanceof AppError ? e.message : 'The server could not be reached. Try again.'
      } finally {
        await queryClient.invalidateQueries({ queryKey: ['quality'] })
        await queryClient.invalidateQueries({ queryKey: ['orders'] })
        await queryClient.invalidateQueries({ queryKey: ['order'] })
      }
    })
}

type Read<T> = { ok: true; value: T } | { ok: false }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const }),
  )

export function useQualityStats(window: Window, scope: 'own' | 'team') {
  const { account, authState } = useSession()
  const caps = useQualityCaps()
  const allowed = scope === 'team' ? caps.view : caps.own
  const on = account !== null && authState === 'authenticated' && allowed
  const q = useQuery({
    queryKey: ['quality', 'stats', account?.account_id, account?.tenant_id, scope, window],
    queryFn: async () => {
      const [people, departments, clients, entries] = await Promise.all([
        read(fetchQualityPeople(window)),
        scope === 'team' ? read(fetchQualityDepartments(window)) : null,
        scope === 'team' ? read(fetchQualityClients(window)) : null,
        read(fetchQualityEntries({ ...window, limit: 200 })),
      ])
      return {
        people: people.ok ? people.value.map((p) => ({ id: p.person_id, ...figuresFrom(p) })) : null,
        departments: departments?.ok ? departments.value.map((d) => ({ id: d.department, ...figuresFrom(d) })) : null,
        clients: clients?.ok ? clients.value.map((c) => ({ id: c.client_id, ...figuresFrom(c) })) : null,
        entries: entries.ok ? entries.value.map(entryFrom) : null,
        unread: [
          !people.ok ? 'people' : null,
          departments && !departments.ok ? 'departments' : null,
          clients && !clients.ok ? 'clients' : null,
          !entries.ok ? 'entries' : null,
        ].flatMap((x) => (x ? [x] : [])),
      }
    },
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })
  return { ...q, allowed }
}
