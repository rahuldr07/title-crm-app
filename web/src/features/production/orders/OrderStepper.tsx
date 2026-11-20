import { useGo } from '@/shared/hooks/useGo'
import { IconButton } from '@/shared/ui/Button'
import { orderNeighbours } from './ordersView'

export function OrderStepper({ orderId }: { orderId: string }) {
  const go = useGo()
  const { prev, next, at, of } = orderNeighbours(orderId)
  if (at < 0 || of < 2) return null
  const open = (id: string | undefined) => id && go({ to: '/orders/$orderId', params: { orderId: id } })
  return (
    <span className="inline-flex items-center gap-1" role="group" aria-label={`Order ${at + 1} of ${of} in your list`}>
      <IconButton variant="ghost" label="Previous order in this list" disabled={!prev} why="This is the first order in the list." onClick={() => open(prev)}>
        ‹
      </IconButton>
      <IconButton variant="ghost" label="Next order in this list" disabled={!next} why="This is the last order in the list." onClick={() => open(next)}>
        ›
      </IconButton>
    </span>
  )
}
