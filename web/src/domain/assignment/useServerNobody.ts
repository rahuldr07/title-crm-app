import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchNobody, nobodyKey } from '@/domain/orders/nobody.api'
import { useAssignmentOnServer } from './useAssignmentServer'

export function useServerNobody() {
  const { account } = useSession()
  return useQuery({ queryKey: nobodyKey(account), queryFn: fetchNobody, enabled: useAssignmentOnServer(), retry: false, staleTime: 10_000 })
}
