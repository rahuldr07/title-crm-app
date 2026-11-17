import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchDesk } from './desk.api'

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
