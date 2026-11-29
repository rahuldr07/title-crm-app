import type { ChatOrder } from '@/domain/chat/source'
import { useGo } from '@/shared/hooks/useGo'
import { Anchor } from '@/shared/ui/Anchor'
import { Due, Status } from '@/shared/ui/Chip'

export function OrderChip({ id }: { id: string }) {
  const navigate = useGo()
  const href = `/orders/${id}`
  return (
    <Anchor href={href} go={() => navigate({ to: href })} className="tf-badge tf-badge--info font-semibold tabular-nums no-underline"
      aria-label={`Order ${id}`}>
      {id}
    </Anchor>
  )
}

export function OrderCard({ order }: { order: ChatOrder }) {
  return (
    <div className="mt-2 grid max-w-sm min-w-0 grid-cols-[minmax(0,1fr)] gap-2 overflow-hidden rounded-card bg-card px-3.5 py-3 text-13 ring-1 ring-border">
      <div className="flex items-baseline justify-between gap-2">
        <OrderChip id={order.id} />
        <span className="truncate text-ink2">{order.client}</span>
      </div>
      <div className="text-ink2">{order.address}</div>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <Status code={order.status} />
        <span>{order.holder ?? 'Nobody on it'}</span>
      </div>
      <Due at={order.due} sent={order.sent} zone="ET" />
    </div>
  )
}
