import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { useBook } from '@/domain/clients/clientBook'
import type { Seen } from '@/domain/orders/orders.api'
import { failureOf } from '@/domain/orders/orderMoves'
import { applyToOrder, changeDraft, createFromDraft, dismissDraft, fetchDraft, fetchAliases, fetchDrafts, fetchIntakeAddress, fetchShadow, fetchWaitingCount, pauseAutomatic, removeAlias, reopenDraft, retryDraft, rotateIntakeAddress, type DraftChange, type DraftStatus } from './intake.api'

const KEY = ['intake']

const queue = createWriteQueue()

export const useIntakeWritesPending = queue.usePending

export function useIntakeCaps(): { view: boolean; manage: boolean; create: boolean } {
  const { account, authState } = useSession()
  const held = account !== null && authState === 'authenticated' ? account.capabilities : []
  return { view: held.includes('intake.view'), manage: held.includes('intake.manage'), create: held.includes('orders.create') }
}

function useScoped<T>(name: string, load: () => Promise<T>, every?: (held: T | undefined) => number | false, on = true) {
  const { account } = useSession()
  const caps = useIntakeCaps()
  return useQuery({
    queryKey: [...KEY, name, account?.account_id, account?.tenant_id],
    queryFn: load,
    enabled: caps.view && on,
    retry: false,
    staleTime: 15_000,
    refetchInterval: every ? (q) => every(q.state.data) : false,
  })
}

export const useIntakeAddress = () => useScoped('address', fetchIntakeAddress)
export const useDrafts = (status: DraftStatus) =>
  useScoped(`drafts-${status}`, () => fetchDrafts(status), (held) => (held?.some((d) => d.reading === 'reading') ? 5_000 : false))
export const useDraft = (id: string | null) => useScoped(`draft-${id}`, () => fetchDraft(id ?? ''), (held) => (held?.reading === 'reading' ? 5_000 : false), id !== null)
export const useWaitingCount = () => useScoped('count', fetchWaitingCount)

export interface IntakeOutcome {
  error: string | null
  stale: boolean
  duplicate: boolean
  code: string | null
  fields: string[]
  number?: string
}

const failed = (e: unknown, order: string): IntakeOutcome => {
  const { stale, message } = failureOf(e, order)
  return {
    error: message,
    stale,
    duplicate: e instanceof AppError && e.code === 'intake.duplicate_order',
    code: e instanceof AppError ? e.code : null,
    fields: e instanceof AppError ? Object.keys(e.fields) : [],
  }
}

export function useIntakeWrites() {
  const queryClient = useQueryClient()
  const attempt = (work: () => Promise<Partial<IntakeOutcome> | void>, order = 'the order'): Promise<IntakeOutcome> =>
    queue.run(async () => {
      try {
        return { error: null, stale: false, duplicate: false, code: null, fields: [], ...((await work()) ?? {}) }
      } catch (e) {
        return failed(e, order)
      } finally {
        await queryClient.invalidateQueries({ queryKey: KEY })
        await queryClient.invalidateQueries({ queryKey: ['orders'] })
        void queryClient.invalidateQueries({ queryKey: ['order'] })
        void queryClient.invalidateQueries({ queryKey: ['reports'] })
        void queryClient.invalidateQueries({ queryKey: ['assignment', 'waiting'] })
      }
    })
  return {
    change: (id: string, body: DraftChange) => attempt(async () => void (await changeDraft(id, body))),
    create: (id: string, confirmDuplicate = false) => attempt(async () => ({ number: (await createFromDraft(id, confirmDuplicate)).number })),
    apply: (id: string, seen: Seen, order: string) => attempt(async () => ({ number: (await applyToOrder(id, seen)).number }), order),
    dismiss: (id: string, reason: string) => attempt(async () => void (await dismissDraft(id, reason))),
    reopen: (id: string) => attempt(async () => void (await reopenDraft(id))),
    retry: (id: string) => attempt(async () => void (await retryDraft(id))),
    pause: (paused: boolean) => attempt(async () => void (await pauseAutomatic(paused))),
    rotate: () => attempt(async () => void (await rotateIntakeAddress())),
  }
}

export function useClientAliases(clientId: string | null) {
  const { account } = useSession()
  const { server, caps } = useBook()
  return useQuery({
    queryKey: [...KEY, 'aliases', clientId, account?.account_id, account?.tenant_id],
    queryFn: () => fetchAliases(clientId ?? ''),
    enabled: clientId !== null && server && caps.viewClients,
    retry: false,
    staleTime: 15_000,
  })
}

export function useShadow(clientId: string | null) {
  const { account } = useSession()
  const { server, caps } = useBook()
  return useQuery({
    queryKey: [...KEY, 'shadow', clientId, account?.account_id, account?.tenant_id],
    queryFn: () => fetchShadow(clientId ?? ''),
    enabled: clientId !== null && server && caps.viewClients,
    retry: false,
    staleTime: 15_000,
  })
}

export function useAliasWrites() {
  const queryClient = useQueryClient()
  return {
    remove: (id: string): Promise<string | null> =>
      queue.run(async () => {
        try {
          await removeAlias(id)
          return null
        } catch (e) {
          return failureOf(e, 'the name').message
        } finally {
          await queryClient.invalidateQueries({ queryKey: KEY })
        }
      }),
  }
}
