import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { loadDeliveries, type Delivery } from '@/data/deliveries'
import { useOrderState } from '@/domain/orders/orders'
import { sessionDeliveries } from '@/domain/orders/deliveries'

export function useDeliveries(): UseQueryResult<Delivery[]> {
  const history = useQuery({
    queryKey: ['deliveries'],
    queryFn: loadDeliveries,
    staleTime: Infinity,
    gcTime: Infinity,
  })
  useOrderState()
  const sent = sessionDeliveries()
  if (!history.data || !sent.length) return history
  return { ...history, data: [...history.data, ...sent] }
}
