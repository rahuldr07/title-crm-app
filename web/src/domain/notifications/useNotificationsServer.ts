import { useEffect } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import {
  changePreferences,
  fetchNotifications,
  fetchPreferences,
  fetchUnread,
  markAllRead,
  markRead,
  type PreferenceBody,
} from './notifications.api'
import { leaveServerNotifications, setServerNotifications } from './notificationsBook'

export const NOTICE_KEY = ['notifications']

const queue = createWriteQueue()

export const useNoticeWritesPending = queue.usePending

const useScope = () => {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && account.capabilities.includes('notifications.own')
  return { on, key: [...NOTICE_KEY, account?.account_id, account?.tenant_id] as const }
}

export function useNotificationsServer(): void {
  const { on, key } = useScope()
  const q = useQuery({
    queryKey: [...key, 'unread'],
    queryFn: fetchUnread,
    enabled: on,
    retry: false,
    staleTime: 20_000,
    refetchInterval: 60_000,
  })
  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerNotifications({ unread: data.count, failed: false })
    else if (on && error) setServerNotifications({ unread: 0, failed: true })
    else if (!on || isPending) leaveServerNotifications()
  }, [on, data, error, isPending])
}

export function useNoticeList() {
  const { on, key } = useScope()
  return useInfiniteQuery({
    queryKey: [...key, 'list'],
    queryFn: ({ pageParam }) => fetchNotifications(pageParam),
    initialPageParam: undefined as { before_at: string; before_id: string } | undefined,
    getNextPageParam: (last) =>
      last.next_before_at && last.next_before_id ? { before_at: last.next_before_at, before_id: last.next_before_id } : undefined,
    enabled: on,
    retry: false,
    staleTime: 0,
  })
}

export function usePreferences() {
  const { on, key } = useScope()
  return useQuery({ queryKey: [...key, 'preferences'], queryFn: fetchPreferences, enabled: on, retry: false, staleTime: 60_000 })
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function useNoticeWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: NOTICE_KEY })
      }
    })
  return {
    read: (id: string) => attempt(() => markRead(id)),
    readAll: () => attempt(() => markAllRead()),
    prefer: (items: PreferenceBody[]) => attempt(() => changePreferences(items)),
  }
}
