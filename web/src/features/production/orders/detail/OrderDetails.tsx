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

function Tag({ t, set, onPoint }: { t: Target | null; set: DocSet | null; onPoint: Point }) {
  const text = tagOf(t, set)
  if (!t || !text) return null
  return (
    <Press label={`${text}: show where this was read`} className="tf-badge tf-badge--secondary min-h-6 px-2 text-xs hover:bg-surface3" onClick={() => onPoint(t, true)}>
      {text}
    </Press>
  )
}

function Row({ t, lit, onPoint, className, children }: { t: Target | null; lit: string | null; onPoint: Point; className?: string; children: ReactNode }) {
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
        <span className="w-26 flex-none text-13 text-ink2">{r.label}</span>
        <span className={cn('min-w-0 flex-1 basis-32 break-words', value ? 'font-medium' : 'text-ink2')}>{value ?? (left ? 'Left for the searcher to find' : 'Not given')}</span>
        <span className="flex items-center gap-1">
          {value ? <CopyButton value={value} what={r.label.toLowerCase()} /> : null}
          <Tag t={r.target} set={set} onPoint={onPoint} />
        </span>
      </Row>
    )
  }
  return (
    <Card id="order">
      <CardHead title="Order fields" />
      <CardBody>
        <div className="@container">
        <div className="grid gap-x-6 gap-y-3 @min-[40rem]:grid-cols-2 @min-[62rem]:grid-cols-3">
          {GROUPS.map((g) => (
            <section key={g.title} aria-label={g.title} className="@container min-w-0">
              <h3 className="tf-eyebrow px-2">{g.title}</h3>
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
                        <span className="w-26 flex-none text-13 text-ink2">{k}</span>
                        <span className="min-w-0 flex-1 basis-32 font-medium break-words">{v}</span>
                        <span className="flex items-center">
                          <CopyButton value={v} what={k.toLowerCase()} />
                        </span>
                      </Row>
                    ) : null,
                  )
                : null}
            </section>
          ))}
          <section aria-label="Client instructions" className="@container min-w-0">
            <h3 className="tf-eyebrow px-2">Client instructions</h3>
            {form.instructions.length ? (
              form.instructions.map((ins, i) => {
                const t = targetOf(`instruction-${i}`, 'This instruction', ins.source)
                return (
                  <Row key={t.key} t={t} lit={lit} onPoint={onPoint}>
                    <span className="min-w-0 flex-1 basis-40 break-words">{ins.text}</span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      {ins.only_in_email ? <Chip kind="r">Only in the email</Chip> : null}
                      <CopyButton value={ins.text} what="instruction" />
                      <Tag t={t} set={set} onPoint={onPoint} />
                    </span>
                  </Row>
                )
              })
            ) : (
              <p className="px-2 py-1 text-sm text-ink2">None on the form or in the email</p>
            )}
          </section>
        </div>
        </div>
      </CardBody>
    </Card>
  )
}
