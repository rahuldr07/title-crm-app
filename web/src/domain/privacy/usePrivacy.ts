import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import {
  addRequest,
  cancelRequest,
  changeRetention,
  fetchRequests,
  fetchRetention,
  fetchRuns,
  processRequest,
  runRetention,
  type RequestKindCode,
  type RetentionKind,
} from './privacy.api'

const KEY = ['privacy']

const queue = createWriteQueue()

export const usePrivacyWritesPending = queue.usePending

export function usePrivacyScope() {
  const { account, authState } = useSession()
  const held = account?.capabilities ?? []
  const on = account !== null && authState === 'authenticated'
  return {
    key: [...KEY, account?.account_id, account?.tenant_id] as const,
    mayFile: on && held.includes('privacy.request'),
    mayManage: on && held.includes('privacy.requests.manage'),
  }
}

export function useRetention() {
  const { key, mayManage } = usePrivacyScope()
  return useQuery({ queryKey: [...key, 'retention'], queryFn: fetchRetention, enabled: mayManage, retry: false })
}

export function useRetentionRuns() {
  const { key, mayManage } = usePrivacyScope()
  return useQuery({ queryKey: [...key, 'runs'], queryFn: fetchRuns, enabled: mayManage, retry: false })
}

export function useDataRequests() {
  const { key, mayFile, mayManage } = usePrivacyScope()
  return useQuery({ queryKey: [...key, 'requests'], queryFn: fetchRequests, enabled: mayFile || mayManage, retry: false })
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function usePrivacyWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: KEY })
      }
    })
  return {
    retain: (kind: RetentionKind, days: number) => attempt(() => changeRetention(kind, days)),
    runNow: () => attempt(() => runRetention()),
    file: (kind: RequestKindCode, note?: string) => attempt(() => addRequest({ kind, ...(note ? { note } : {}) })),
    cancel: (id: string) => attempt(() => cancelRequest(id)),
    process: (id: string, decision: 'complete' | 'refuse', note?: string) => attempt(() => processRequest(id, decision, note)),
  }
}
