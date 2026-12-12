import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { assignAll, assignStage, fetchCapacity, fetchExceptions, fetchMyWork, previewAssignAll, reassignStage, replaceNow, unassignStage, type PlaceBody, type WireStageCode } from './assignment.api'
import { fetchGiven, fetchWaiting, giveOut, previewGiveOut } from './giveOut.api'

const KEY = ['assignment']

const queue = createWriteQueue()

export const useAssignmentWritesPending = queue.usePending

export function useAssignmentOnServer(): boolean {
  const { account, authState } = useSession()
  return account !== null && authState === 'authenticated' && account.capabilities.includes('assign.view')
}

function useScoped<T>(name: string, load: () => Promise<T>) {
  const { account } = useSession()
  const on = useAssignmentOnServer()
  return useQuery({
    queryKey: [...KEY, name, account?.account_id, account?.tenant_id],
    queryFn: load,
    enabled: on,
    retry: false,
    staleTime: 10_000,
  })
}

export const useServerExceptions = () => useScoped('exceptions', fetchExceptions)

export const useServerCapacity = () => useScoped('capacity', fetchCapacity)

export function useGiven(day: string | undefined) {
  const { account } = useSession()
  return useQuery({ queryKey: [...KEY, 'given', account?.account_id, account?.tenant_id, day], queryFn: () => fetchGiven(day ?? ''), enabled: useAssignmentOnServer() && !!day, retry: false, staleTime: 10_000, placeholderData: keepPreviousData })
}

export function useMayGiveOut(): boolean {
  const { account } = useSession()
  return useAssignmentOnServer() && !!account?.capabilities.includes('assign.manage')
}

export function useWaiting() {
  const { account } = useSession()
  return useQuery({ queryKey: [...KEY, 'waiting', account?.account_id, account?.tenant_id], queryFn: fetchWaiting, enabled: useMayGiveOut(), retry: false, staleTime: 10_000 })
}

export function useGiveOutPreview(ids: readonly string[]) {
  const { account } = useSession()
  return useQuery({ queryKey: ['give-out-preview', account?.account_id, account?.tenant_id, ...ids], queryFn: () => previewGiveOut(ids), enabled: useMayGiveOut() && ids.length > 0, retry: false, staleTime: 0, gcTime: 0 })
}

export function useServerMyWork() {
  const { account, authState } = useSession()
  return useQuery({
    queryKey: [...KEY, 'my-work', account?.account_id, account?.tenant_id],
    queryFn: () => fetchMyWork(),
    enabled: account !== null && authState === 'authenticated' && account.capabilities.includes('assign.own'),
    retry: false,
    staleTime: 30_000,
  })
}

export function useStaffWork(staffMemberId: string | undefined) {
  const { account } = useSession()
  const on = useAssignmentOnServer()
  return useQuery({
    queryKey: [...KEY, 'work-of', account?.account_id, account?.tenant_id, staffMemberId],
    queryFn: () => fetchMyWork(staffMemberId),
    enabled: on && !!staffMemberId,
    retry: false,
    staleTime: 10_000,
  })
}

export interface Outcome<T = undefined> {
  error: string | null
  confirm: readonly string[]
  value?: T
}

const reason = (e: unknown): Outcome => ({
  error: e instanceof AppError ? e.message : 'The server could not be reached. Try again.',
  confirm: e instanceof AppError && e.code === 'assignment.soft_block' ? e.confirm : [],
})

export function useAssignmentWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<Outcome<T>> =>
    queue.run(async () => {
      try {
        return { error: null, confirm: [], value: await work() }
      } catch (e) {
        return reason(e) as Outcome<T>
      } finally {
        await queryClient.invalidateQueries({ queryKey: KEY })
        await queryClient.invalidateQueries({ queryKey: ['orders'] })
        await queryClient.invalidateQueries({ queryKey: ['order'] })
        void queryClient.invalidateQueries({ queryKey: ['reports'] })
      }
    })
  return {
    assign: (orderId: string, stage: WireStageCode, body: PlaceBody) => attempt(() => assignStage(orderId, stage, body)),
    reassign: (orderId: string, stage: WireStageCode, body: PlaceBody) => attempt(() => reassignStage(orderId, stage, body)),
    unassign: (orderId: string, stage: WireStageCode) => attempt(() => unassignStage(orderId, stage)),
    replace: () => attempt(() => replaceNow()),
    previewAll: (orderId: string) => attempt(() => previewAssignAll(orderId)),
    assignAll: (orderId: string, body: { confirm?: string[]; override_reason?: string }) => attempt(() => assignAll(orderId, body)),
    giveOut: (ids: readonly string[]) => attempt(() => giveOut(ids)),
  }
}
