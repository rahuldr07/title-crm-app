import type { ReactNode } from 'react'
import { checkRows, type OrderForm } from '@/domain/intake/searchForms'
import { LABELS, WIRES, targetOf, type FieldKey } from '@/domain/intake/takeIn'
import type { WireOrderDetail } from '@/domain/orders/orders.api'
import { etWall, fieldsOf } from '@/domain/orders/orders.map'
import { cn } from '@/shared/lib/cn'
import { tagOf, type DocSet, type Target } from '@/shared/lib/docView'
import { TZ, fmtDT, fmtDate, parseIso } from '@/shared/lib/format'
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

function Row({ t, lit, onPoint, children }: { t: Target | null; lit: string | null; onPoint: Point; children: ReactNode }) {
  return (
    <div
      className={cn('group flex min-h-8 flex-wrap items-center gap-x-2 rounded-xs px-2 text-sm hover:bg-surface3 [&>:last-child]:ml-auto', t && lit === t.key && 'ring-2 ring-primary')}
      onPointerEnter={() => onPoint(t)}
      onFocus={() => onPoint(t)}
    >
      {children}
    </div>
  )
}

interface Line {
  key: string
  label: string
  value: string | null
  target: Target | null
  changed: boolean
  left: boolean
}

const common = (tags: string[]): string | null => {
  const count = new Map<string, number>()
  for (const t of tags) count.set(t, (count.get(t) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

export function OrderDetails({
  form,
  detail,
  place,
  set,
  lit,
  onPoint,
  edit,
}: {
  form: OrderForm | null
  detail: WireOrderDetail | null
  place: string
  set: DocSet | null
  lit: string | null
  onPoint: Point
  edit: ReactNode
}) {
  const rows = form ? checkRows(form) : []
  const edited = new Set<string>()
  for (const e of [...(detail?.activity ?? [])].filter((x) => x.kind === 'changed').sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)))
    for (const w of fieldsOf(e)) {
      if (e.data.from_intake) edited.delete(w)
      else edited.add(w)
    }
  const make = (key: string, label: string, f: string | null, d: string | null | undefined, wires: readonly string[], target: Target | null = null): Line => {
    const changed = wires.some((w) => edited.has(w))
    return { key, label, value: (changed ? d : f || d) || null, target: changed ? null : target, changed, left: false }
  }
  const read = (key: FieldKey, d: string | null | undefined, label = LABELS[key]): Line => {
    const r = rows.find((x) => x.key === key)
    const line = make(key, label, r?.values[0]?.text ?? null, d, WIRES[key], r?.target ?? null)
    return { ...line, left: !line.value && !line.changed && !!form && WIRES[key].some((w) => form.readings[w]?.state === 'left_for_searcher') }
  }
  const people = (list: readonly string[] | undefined) => list?.join('; ') || null
  const groups: { title: string; lines: Line[] }[] = [
    {
      title: 'Order',
      lines: [
        read('client', detail?.client_name),
        read('file', detail?.client_file_number),
        read('product', detail?.product_name),
        make('received', 'Received', form?.received ?? null, detail ? `${fmtDT(etWall(detail.received_at))} ${TZ}` : null, []),
        make('effective', 'Effective date', form?.effective ?? null, detail?.effective_on ? fmtDate(parseIso(detail.effective_on)) : null, ['effective_on']),
      ],
    },
    {
      title: 'Property',
      lines: [
        read('address', detail && [[detail.property_street, detail.property_city].filter(Boolean).join(', '), [detail.property_state, detail.property_zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')),
        read('county', place),
        read('parcel', detail?.parcel_number),
        read('legal', null),
      ],
    },
    { title: 'People', lines: [read('buyers', people(detail?.buyers), 'Buyers'), read('sellers', people(detail?.sellers), 'Sellers'), read('lender', null)] },
  ]
  const source = common(groups.flatMap((g) => g.lines.flatMap((l) => tagOf(l.target, set) ?? [])))
  const changedInstructions = edited.has('instructions')
  const instructions =
    form && !changedInstructions
      ? form.instructions.map((ins, i) => ({ ...ins, target: targetOf(`instruction-${i}`, 'This instruction', ins.source), changed: false }))
      : detail?.instructions
        ? [{ text: detail.instructions, only_in_email: false, target: null, changed: changedInstructions }]
        : []
  const lead = set ? (source ? `Read from ${source}` : null) : form ? 'Typed in by hand' : null
  return (
    <Card id="order">
      <CardHead title="Order details" actions={edit} />
      <CardBody>
        {lead ? <p className="mb-2 px-2 text-13 text-ink2">{lead}</p> : null}
        <div className="@container">
          <div className="grid gap-x-6 gap-y-3 @min-[40rem]:grid-cols-2 @min-[62rem]:grid-cols-3">
            {groups.map((g) => (
              <section key={g.title} aria-label={g.title} className="@container min-w-0">
                <h3 className="tf-eyebrow px-2">{g.title}</h3>
                {g.lines.map((l) => {
                  const tag = tagOf(l.target, set)
                  return (
                    <Row key={l.key} t={l.target} lit={lit} onPoint={onPoint}>
                      <span className="w-26 flex-none text-13 text-ink2">{l.label}</span>
                      <span className={cn('min-w-0 flex-1 basis-32 break-words', l.value ? 'font-medium' : 'text-ink2')}>{l.value ?? (l.left ? 'Left for the searcher to find' : 'Not given')}</span>
                      <span className="flex items-center gap-1">
                        {l.changed ? <Chip kind="r">Changed since the form</Chip> : tag && tag !== source ? <Tag t={l.target} set={set} onPoint={onPoint} /> : null}
                        {l.value ? <CopyButton value={l.value} what={l.label.toLowerCase()} /> : null}
                      </span>
                    </Row>
                  )
                })}
              </section>
            ))}
            <section aria-label="Client instructions" className="@container min-w-0">
              <h3 className="tf-eyebrow px-2">Client instructions</h3>
              {instructions.length ? (
                instructions.map((ins) => {
                  const tag = tagOf(ins.target, set)
                  return (
                    <Row key={ins.target?.key ?? 'instructions'} t={ins.target} lit={lit} onPoint={onPoint}>
                      <span className="min-w-0 flex-1 basis-40 break-words">{ins.text}</span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        {ins.changed ? <Chip kind="r">Changed since the form</Chip> : ins.only_in_email ? <Chip kind="r">Only in the email</Chip> : tag && tag !== source ? <Tag t={ins.target} set={set} onPoint={onPoint} /> : null}
                        <CopyButton value={ins.text} what="instruction" />
                      </span>
                    </Row>
                  )
                })
              ) : (
                <p className="px-2 py-1 text-sm text-ink2">None</p>
              )}
            </section>
          </div>
        </div>
      </CardBody>
    </Card>
  )
}
