import type { ReactNode } from 'react'
import { checkRows, type OrderForm } from '@/domain/intake/searchForms'
import { GROUPS, WIRES, targetOf, type FieldKey } from '@/domain/intake/takeIn'
import { cn } from '@/shared/lib/cn'
import { tagOf, type DocSet, type Target } from '@/shared/lib/docView'
import { Press } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { CopyButton } from '@/shared/ui/CopyButton'

export type Point = (t: Target | null, show?: boolean) => void

export function Tag({ t, set, onPoint }: { t: Target | null; set: DocSet | null; onPoint: Point }) {
  const text = tagOf(t, set)
  if (!t || !text) return null
  return (
    <Press label={`${text}: show where this was read`} className="tf-badge tf-badge--secondary hover:bg-surface3" onClick={() => onPoint(t, true)}>
      {text}
    </Press>
  )
}

export function Row({ t, lit, onPoint, className, children }: { t: Target | null; lit: string | null; onPoint: Point; className?: string; children: ReactNode }) {
  return (
    <div
      className={cn('grid items-center gap-x-3 gap-y-1 rounded-ctl px-3 py-2 @min-[34rem]:grid-cols-[9rem_minmax(0,1fr)_auto]', className, t && lit === t.key && 'ring-2 ring-primary')}
      onPointerEnter={() => onPoint(t)}
      onFocus={() => onPoint(t)}
    >
      {children}
    </div>
  )
}

const KEYS: Partial<Record<string, readonly FieldKey[]>> = { Property: ['address', 'county', 'parcel', 'legal'] }

export function OrderDetails({ form, set, lit, onPoint }: { form: OrderForm; set: DocSet | null; lit: string | null; onPoint: Point }) {
  const rows = checkRows(form)
  const line = (key: FieldKey) => {
    const r = rows.find((x) => x.key === key)
    if (!r) return null
    const value = r.values[0]?.text ?? null
    const left = !value && WIRES[key].some((w) => form.readings[w]?.state === 'left_for_searcher')
    return (
      <Row key={key} t={r.target} lit={lit} onPoint={onPoint}>
        <span className="text-13 text-ink2">{r.label}</span>
        <span className={cn('min-w-0 break-words', value ? 'text-15 font-medium' : 'text-ink2')}>{value ?? (left ? 'Left for the searcher to find' : 'Not given')}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {value ? <CopyButton value={value} what={r.label.toLowerCase()} /> : null}
          <Tag t={r.target} set={set} onPoint={onPoint} />
        </span>
      </Row>
    )
  }
  return (
    <Card id="order" collapsible>
      <CardHead title="All order details" />
      <CardBody>
        <div className="@container grid gap-4">
          {GROUPS.map((g) => (
            <section key={g.title} aria-label={g.title}>
              <h3 className="tf-eyebrow mb-1 px-3">{g.title}</h3>
              {(KEYS[g.title] ?? g.keys).map(line)}
              {g.title === 'Order'
                ? (
                    [
                      ['Received', form.received],
                      ['Effective date', form.effective],
                    ] as const
                  ).map(([k, v]) =>
                    v ? (
                      <Row key={k} t={null} lit={lit} onPoint={onPoint}>
                        <span className="text-13 text-ink2">{k}</span>
                        <span className="min-w-0 text-15 font-medium break-words">{v}</span>
                        <span className="flex items-center">
                          <CopyButton value={v} what={k.toLowerCase()} />
                        </span>
                      </Row>
                    ) : null,
                  )
                : null}
            </section>
          ))}
          <section aria-label="Client instructions">
            <h3 className="tf-eyebrow mb-1 px-3">Client instructions</h3>
            {form.instructions.length ? (
              form.instructions.map((ins, i) => {
                const t = targetOf(`instruction-${i}`, 'This instruction', ins.source)
                return (
                  <Row key={t.key} t={t} lit={lit} onPoint={onPoint}>
                    <span className="min-w-0 break-words @min-[34rem]:col-span-2">{ins.text}</span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      {ins.only_in_email ? <Chip kind="r">Only in the email</Chip> : null}
                      <CopyButton value={ins.text} what="instruction" />
                      <Tag t={t} set={set} onPoint={onPoint} />
                    </span>
                  </Row>
                )
              })
            ) : (
              <p className="px-3 py-2 text-ink2">None on the form or in the email</p>
            )}
          </section>
        </div>
      </CardBody>
    </Card>
  )
}
