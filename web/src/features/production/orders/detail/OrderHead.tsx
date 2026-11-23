import type { ReactNode } from 'react'
import { CopyButton } from '@/shared/ui/CopyButton'
import { RowActions, type RowAction } from '@/shared/ui/RowActions'
import { OrderStepper } from '@/features/production/orders/OrderStepper'
import { useTitlePart } from '@/shared/hooks/useTitlePart'

export const META = 'flex min-w-0 flex-1 basis-80 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink2'
export const ROW2 = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2'

export function OrderHead({
  id,
  title,
  copy,
  due,
  report,
  more,
  meta,
  work,
}: {
  id: string
  title: string
  copy: string
  due: ReactNode
  report: ReactNode
  more: RowAction[]
  meta: ReactNode
  work?: ReactNode
}) {
  useTitlePart('page', title)
  return (
    <header className="tf-pagehead tf-pagehead--band flex-col! items-stretch! gap-2!">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-[639px]:[&_.tf-btn]:min-h-11">
        <div className="mr-auto flex min-w-0 items-center gap-1.5">
          <h1 className="tf-page-title">{title}</h1>
          <CopyButton value={title} what={copy} />
        </div>
        <div className="order-last max-[639px]:basis-full min-[640px]:order-none">{due}</div>
        <div className="flex flex-wrap items-center gap-2">
          <OrderStepper orderId={id} />
          {report}
          {more.length ? <RowActions name={title} actions={more} /> : null}
        </div>
      </div>
      {work ?? (
        <div className={ROW2}>
          <p className={`m-0 ${META}`}>{meta}</p>
        </div>
      )}
    </header>
  )
}
