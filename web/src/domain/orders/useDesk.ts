import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchDesk, fetchTimeWorked } from './desk.api'

export function useDesk(departmentId?: string) {
  const { account, authState } = useSession()
  return useQuery({
    queryKey: ['orders', 'desk', departmentId ?? 'all', account?.account_id, account?.tenant_id],
    queryFn: () => fetchDesk(departmentId),
    enabled: account !== null && authState === 'authenticated',
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}

export function useTimeWorked(window: { since?: string; until?: string; person_id?: string }) {
  const { account, authState } = useSession()
  return useQuery({
    queryKey: ['orders', 'time-worked', account?.account_id, account?.tenant_id, window],
    queryFn: () => fetchTimeWorked(window),
    enabled: account !== null && authState === 'authenticated',
    retry: false,
    staleTime: 60_000,
  })
}
