import { useGo } from '@/shared/hooks/useGo'
import { IconButton } from '@/shared/ui/Button'
import { orderNeighbours } from './ordersView'

const FIRST = 'This is the first order in the list.'
const LAST = 'This is the last order in the list.'

export function OrderStepper({ orderId }: { orderId: string }) {
  const go = useGo()
  const { prev, next, at, of } = orderNeighbours(orderId)
  if (at < 0 || of < 2) return null
  const open = (id: string | undefined) => id && go({ to: '/orders/$orderId', params: { orderId: id } })
  return (
    <span className="inline-flex items-center gap-1 max-[639px]:[&_.tf-btn]:min-w-11 [&_.tf-why]:sr-only" role="group" aria-label={`Order ${at + 1} of ${of} in your list`}>
      <span title={prev ? undefined : FIRST}>
        <IconButton variant="ghost" label="Previous order in this list" disabled={!prev} why={FIRST} onClick={() => open(prev)}>
          ‹
        </IconButton>
      </span>
      <span title={next ? undefined : LAST}>
        <IconButton variant="ghost" label="Next order in this list" disabled={!next} why={LAST} onClick={() => open(next)}>
          ›
        </IconButton>
      </span>
    </span>
  )
}
