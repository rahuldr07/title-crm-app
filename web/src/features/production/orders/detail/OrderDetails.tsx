import type { ReactNode } from 'react'
import type { OrderForm } from '@/domain/intake/searchForms'
import type { WireOrderDetail } from '@/domain/orders/orders.api'
import { cn } from '@/shared/lib/cn'
import { tagOf, type DocSet, type Target } from '@/shared/lib/docView'
import { Press } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { CopyButton } from '@/shared/ui/CopyButton'
import { detailLines } from './orderForm'

export type Point = (t: Target | null, show?: boolean) => void

export function Tag({ t, set, onPoint }: { t: Target | null; set: DocSet | null; onPoint: Point }) {
  const text = tagOf(t, set)
  if (!t || !text) return null
  return (
    <Press label={`${text}: show where this was read`} className="tf-badge tf-badge--secondary min-h-6 px-2 text-xs hover:bg-surface3" onClick={() => onPoint(t, true)}>
      {text}
    </Press>
  )
}

export function Row({ t, lit, onPoint, className, children }: { t: Target | null; lit: string | null; onPoint: Point; className?: string | false; children: ReactNode }) {
  return (
    <div
      className={cn('group flex min-h-8 flex-wrap items-center gap-x-2 rounded-xs px-2 text-sm hover:bg-surface3 [&>:last-child]:ml-auto', className, t && lit === t.key && 'ring-2 ring-primary')}
      onPointerEnter={() => onPoint(t)}
      onFocus={() => onPoint(t)}
    >
      {children}
    </div>
  )
}

export function OrderDetails({
  form,
  detail,
  place,
  set,
  failed,
  lit,
  onPoint,
  edit,
}: {
  form: OrderForm | null
  detail: WireOrderDetail | null
  place: string
  set: DocSet | null
  failed: boolean
  lit: string | null
  onPoint: Point
  edit: ReactNode
}) {
  const { groups, instructions, changedInstructions, source, first } = detailLines(form, detail, place, set)
  const lead = failed ? 'The client’s documents could not be read.' : set ? (source ? `Read from ${source}` : null) : form ? 'Typed in by hand' : null
  return (
    <Card id="order">
      <CardHead title="Order details" actions={edit} />
      <CardBody>
        {lead ? (
          set && source && first ? (
            <Press label={`${lead}: show where this was read`} className="mb-2 px-2 text-13 text-ink2 hover:underline" onClick={() => onPoint(first, true)}>
              {lead}
            </Press>
          ) : (
            <p className="mb-2 px-2 text-13 text-ink2">{lead}</p>
          )
        ) : null}
        <div className="@container">
          <div className="grid gap-x-6 gap-y-3 @min-[40rem]:grid-cols-2 @min-[62rem]:grid-cols-3">
            {groups.map((g) => (
              <section key={g.title} className="@container min-w-0">
                <h3 className="tf-eyebrow px-2">{g.title}</h3>
                {g.lines.map((l) => {
                  const tag = tagOf(l.target, set)
                  return (
                    <Row key={l.key} t={l.target} lit={lit} onPoint={onPoint}>
                      <span className="w-26 flex-none text-13 text-ink2">{l.label}</span>
                      <span className={cn('min-w-0 flex-1 basis-32 break-words', l.value ? 'font-medium' : 'text-ink2')}>{l.value ?? (l.left ? 'Left for the searcher to find' : 'Not given')}</span>
                      <span className="flex items-center gap-1">
                        {l.changed && set ? <Chip kind="r">Changed since the form</Chip> : tag && tag !== source ? <Tag t={l.target} set={set} onPoint={onPoint} /> : null}
                        {l.value ? <CopyButton value={l.value} what={l.label.toLowerCase()} /> : null}
                      </span>
                    </Row>
                  )
                })}
              </section>
            ))}
            <section className="@container min-w-0">
              <h3 className="tf-eyebrow px-2">Client instructions</h3>
              {instructions.length ? (
                instructions.map((ins) => {
                  const tag = tagOf(ins.target, set)
                  return (
                    <Row key={ins.target?.key ?? 'instructions'} t={ins.target} lit={lit} onPoint={onPoint}>
                      <span className="min-w-0 flex-1 basis-40 break-words">{ins.text}</span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        {ins.changed && set ? <Chip kind="r">Changed since the form</Chip> : ins.only_in_email ? <Chip kind="r">Only in the email</Chip> : tag && tag !== source ? <Tag t={ins.target} set={set} onPoint={onPoint} /> : null}
                        <CopyButton value={ins.text} what="instruction" />
                      </span>
                    </Row>
                  )
                })
              ) : (
                <p className="flex items-center gap-2 px-2 py-1 text-sm text-ink2">
                  None
                  {changedInstructions && set ? <Chip kind="r">Changed since the form</Chip> : null}
                </p>
              )}
            </section>
          </div>
        </div>
      </CardBody>
    </Card>
  )
}
