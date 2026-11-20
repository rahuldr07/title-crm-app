import { useRouterState } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { IconButton } from '@/shared/ui/Button'
import { rememberedList } from './ordersView'
import { useNeighbours } from '@/domain/orders/useOrdersList'

export function OrderStepper({ orderId }: { orderId: string }) {
  const go = useGo()
  const fromList = useRouterState({ select: (s) => (s.location.state as { orderList?: boolean }).orderList === true })
  const { me, tenant } = useSession()
  const near = useNeighbours(fromList ? rememberedList(`${me.id}|${tenant.id}`) : undefined, orderId)
  if (!near || near.at < 0 || near.of < 2) return null
  const { prev, next, at, of } = near
  const step = (id: string | undefined, label: string, glyph: string, end: string) => (
    <IconButton
      variant="ghost"
      label={id ? label : `${label}. ${end}`}
      aria-disabled={id ? undefined : true}
      onClick={() => id && go({ to: '/orders/$orderId', params: { orderId: id }, state: { orderList: true }, replace: true })}
    >
      {glyph}
    </IconButton>
  )
  return (
    <span className="inline-flex items-center gap-1 max-[639px]:[&_.tf-btn]:min-w-11" role="group" aria-label="Orders in your list">
      {step(prev, 'Previous order in this list', '‹', 'This is the first order in the list.')}
      <span className="text-13 tabular-nums text-foreground">
        {at + 1} of {of}
      </span>
      {step(next, 'Next order in this list', '›', 'This is the last order in the list.')}
    </span>
  )
}
