import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { demo } from './demo'
import { API_URL, server } from './server'
import type { Source } from './source'
import type { MoveInput, Order, OrdersQuery, PunchInput, Stage } from './types'

export const source: Source = API_URL ? server : demo

export const useOrders = (q: OrdersQuery) => useQuery({ queryKey: ['orders', q], queryFn: () => source.orders(q) })

export const useOrder = (id: string) => useQuery({ queryKey: ['order', id], queryFn: () => source.order(id) })

export const useToday = () => useQuery({ queryKey: ['today'], queryFn: () => source.today(), refetchInterval: 60_000 })

export const useBalances = () => useQuery({ queryKey: ['balances'], queryFn: () => source.balances() })

export const usePayslips = () => useQuery({ queryKey: ['payslips'], queryFn: () => source.payslips() })

export const useDashboard = () => useQuery({ queryKey: ['dashboard'], queryFn: () => source.dashboard() })

function useRefresh() {
  const qc = useQueryClient()
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: ['orders'] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
    if (id) void qc.invalidateQueries({ queryKey: ['order', id] })
  }
}

export function useMove() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ order, input }: { order: Order; input: MoveInput }) => source.move(order, input),
    onSettled: (_d, _e, v) => refresh(v.order.id),
  })
}

export function useStart() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ order, stage }: { order: Order; stage: Stage }) => source.start(order, stage),
    onSettled: (_d, _e, v) => refresh(v.order.id),
  })
}

export function useAddNote() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ order, body }: { order: Order; body: string }) => source.addNote(order, body),
    onSettled: (_d, _e, v) => refresh(v.order.id),
  })
}

export function usePunch() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: PunchInput) => source.punch(p),
    onSettled: () => void qc.invalidateQueries({ queryKey: ['today'] }),
  })
}
