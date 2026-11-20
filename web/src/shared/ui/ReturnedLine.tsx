import type { Returned } from '@/domain/orders/returned'

export function ReturnedLine({ by, text }: Returned) {
  return (
    <span className="block rounded-ctl bg-warning-soft p-3 text-sm" role="status">
      <b className="font-semibold">
        Returned by {by}
        {text ? ':' : ''}
      </b>
      {text ? ` ${text}` : null}
    </span>
  )
}
