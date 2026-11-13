import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { addCost, addNote, changeOrder, fetchOrder, removeCost, removeNote, type OrderEdit, type Seen, type WireCost, type WireNote, type WireOrderDetail } from './orders.api'
import { orderQueue } from './useOrdersServer'

export interface OrderPage {
  detail: WireOrderDetail | null
  notes: WireNote[]
  costs: WireCost[] | null
  loading: boolean
  failed: boolean
}

export function useOrderPage(uuid: string | undefined): OrderPage {
  const { account, authState } = useSession()
  const read = useQuery({
    queryKey: ['order', account?.account_id, account?.tenant_id, uuid],
    queryFn: () => fetchOrder(uuid ?? ''),
    enabled: account !== null && authState === 'authenticated' && !!uuid,
    retry: false,
    staleTime: 30_000,
  })
  return { detail: read.data ?? null, notes: read.data?.notes ?? [], costs: read.data?.costs ?? null, loading: read.isLoading, failed: read.isError }
}

const sentence = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function useOrderPageWrites(uuid: string) {
  const queryClient = useQueryClient()
  const { account } = useSession()
  const detailKey = ['order', account?.account_id, account?.tenant_id, uuid]
  const attempt = (work: () => Promise<unknown>, listToo = false): Promise<string | null> =>
    orderQueue.run(async () => {
      try {
        await work()
        return null
      } catch (e) {
        return sentence(e)
      } finally {
        void queryClient.invalidateQueries({ queryKey: detailKey })
        if (listToo) void queryClient.invalidateQueries({ queryKey: ['orders', account?.account_id] })
      }
    })
  return {
    addNote: (body: string) => attempt(() => addNote(uuid, body)),
    removeNote: (noteId: string) => attempt(() => removeNote(uuid, noteId)),
    addCost: (description: string, amount: string, billable: boolean) => attempt(() => addCost(uuid, { description, amount, billable })),
    removeCost: (costId: string) => attempt(() => removeCost(uuid, costId)),
    change: (seen: Seen, edit: OrderEdit) => attempt(() => changeOrder(uuid, { ...seen, ...edit }), true),
  }
}
