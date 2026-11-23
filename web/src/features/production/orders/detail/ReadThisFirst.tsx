import type { Order } from '@/data/types'
import type { OrderForm } from '@/domain/intake/searchForms'
import type { DocSet } from '@/shared/lib/docView'
import { Chip } from '@/shared/ui/Chip'
import { Row, Tag, type Point } from './OrderDetails'
import { briefOf, revisedLine, rushLine, type BoardStage, type Told } from './orderForm'

export function ReadThisFirst({ order, form, set, stage, lit, onPoint }: { order: Order; form: OrderForm; set: DocSet | null; stage: BoardStage; lit: string | null; onPoint: Point }) {
  const rush = rushLine(order)
  const { mine, rest } = briefOf(form, stage)
  if (!rush && !mine.length && !rest.length && !form.revised) return <p className="m-0 text-sm text-ink2">Nothing unusual. Everything is routine for this client.</p>
  const told = ({ ins, target }: Told) => (
    <Row key={target.key} t={target} lit={lit} onPoint={onPoint}>
      <span>
        <Chip kind="r">{ins.only_in_email ? 'Only in the email' : 'Client asked'}</Chip>
      </span>
      <span className="min-w-0 break-words">{ins.text}</span>
      <span>
        <Tag t={target} set={set} onPoint={onPoint} />
      </span>
    </Row>
  )
  return (
    <section aria-labelledby="brief-head" className="overflow-hidden rounded-card border border-warning-solid">
      <h2 id="brief-head" className="m-0 bg-warning-soft px-3 py-2 text-15 font-semibold text-warning-text">
        Read this first <span className="font-normal">· what is different about this order</span>
      </h2>
      <div className="@container grid gap-0.5 py-1 font-medium">
        {rush ? (
          <Row t={null} lit={lit} onPoint={onPoint}>
            <span>
              <Chip kind="d">Rush</Chip>
            </span>
            <span className="min-w-0 break-words @min-[34rem]:col-span-2">{rush}</span>
          </Row>
        ) : null}
        {mine.map(told)}
        {form.revised ? (
          <Row t={null} lit={lit} onPoint={onPoint}>
            <span>
              <Chip kind="b">Revised</Chip>
            </span>
            <span className="min-w-0 break-words @min-[34rem]:col-span-2">{revisedLine(form.revised)}</span>
          </Row>
        ) : null}
      </div>
      {rest.length ? (
        <details className="border-t border-border px-3 py-2 text-sm">
          <summary className="cursor-pointer py-1">{rest.length} more for other stages</summary>
          <div className="@container mt-1 grid gap-0.5">{rest.map(told)}</div>
        </details>
      ) : null}
      <p className="m-0 border-t border-border px-3 py-2 text-sm text-ink2">Everything else is routine for this client.</p>
    </section>
  )
}
