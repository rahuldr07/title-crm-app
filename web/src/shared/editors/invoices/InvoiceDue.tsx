import { dueMeta } from '@/domain/orders/orderState'
import { fmtDate } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'

export function InvoiceDue({ due, owing }: { due: Date; owing: boolean }) {
  const { tone, rel } = dueMeta(due, undefined, undefined, undefined, true)
  return (
    <span className={`tf-due--${owing ? tone : 'done'} inline-flex flex-wrap items-center gap-x-2 text-13`}>
      <span className="tf-due__when">
        {fmtDate(due)}{' '}
        <Zone z="ET" />
      </span>
      {owing ? <span className="tf-due__rel">{rel}</span> : null}
    </span>
  )
}
