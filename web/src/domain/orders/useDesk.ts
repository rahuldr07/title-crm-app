import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchDesk, fetchTimeWorked, type DeskPerson } from './desk.api'

export function useDesk(departmentId?: string, on = true) {
  const { account, authState } = useSession()
  return useQuery({
    queryKey: ['orders', 'desk', departmentId ?? 'all', account?.account_id, account?.tenant_id],
    queryFn: () => fetchDesk(departmentId),
    enabled: on && account !== null && authState === 'authenticated',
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

export function useFollowsOthers(): boolean {
  const { can } = useSession()
  return can('quality.rate') || can('assign') || can('all')
}

export function useTeamOthers(): DeskPerson[] {
  const { account } = useSession()
  const desk = useDesk(undefined, useFollowsOthers())
  return (desk.data?.people ?? []).filter((p) => p.account_id !== account?.account_id)
}
