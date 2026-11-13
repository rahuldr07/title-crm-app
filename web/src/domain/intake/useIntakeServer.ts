import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { changeDraft, createFromDraft, dismissDraft, fetchDrafts, fetchIntakeAddress, fetchWaitingCount, reopenDraft, rotateIntakeAddress, type DraftChange, type DraftStatus } from './intake.api'

const KEY = ['intake']

const queue = createWriteQueue()

export const useIntakeWritesPending = queue.usePending

export function useIntakeCaps(): { view: boolean; manage: boolean; create: boolean } {
  const { account, authState } = useSession()
  const held = account !== null && authState === 'authenticated' ? account.capabilities : []
  return { view: held.includes('intake.view'), manage: held.includes('intake.manage'), create: held.includes('orders.create') }
}

function useScoped<T>(name: string, load: () => Promise<T>) {
  const { account } = useSession()
  const caps = useIntakeCaps()
  return useQuery({
    queryKey: [...KEY, name, account?.account_id, account?.tenant_id],
    queryFn: load,
    enabled: caps.view,
    retry: false,
    staleTime: 15_000,
  })
}

export const useIntakeAddress = () => useScoped('address', fetchIntakeAddress)
export const useDrafts = (status: DraftStatus) => useScoped(`drafts-${status}`, () => fetchDrafts(status))
export const useWaitingCount = () => useScoped('count', fetchWaitingCount)

export interface IntakeOutcome {
  error: string | null
  duplicate: boolean
  number?: string
}

const failed = (e: unknown): IntakeOutcome => ({
  error: e instanceof AppError ? e.message : 'The server could not be reached. Try again.',
  duplicate: e instanceof AppError && e.code === 'intake.duplicate_order',
})

export function useIntakeWrites() {
  const queryClient = useQueryClient()
  const attempt = (work: () => Promise<Partial<IntakeOutcome> | void>): Promise<IntakeOutcome> =>
    queue.run(async () => {
      try {
        return { error: null, duplicate: false, ...((await work()) ?? {}) }
      } catch (e) {
        return failed(e)
      } finally {
        await queryClient.invalidateQueries({ queryKey: KEY })
        await queryClient.invalidateQueries({ queryKey: ['orders'] })
        void queryClient.invalidateQueries({ queryKey: ['reports'] })
      }
    })
  return {
    change: (id: string, body: DraftChange) => attempt(async () => void (await changeDraft(id, body))),
    create: (id: string, confirmDuplicate = false) => attempt(async () => ({ number: (await createFromDraft(id, confirmDuplicate)).number })),
    dismiss: (id: string, reason: string) => attempt(async () => void (await dismissDraft(id, reason))),
    reopen: (id: string) => attempt(async () => void (await reopenDraft(id))),
    rotate: () => attempt(async () => void (await rotateIntakeAddress())),
  }
}
