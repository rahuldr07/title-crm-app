import { useState, type ReactNode } from 'react'
import type { DraftChange, WireDraft } from '@/domain/intake/intake.api'
import { GROUPS, isProblem, placeOf, targetOf, type FieldKey, type FieldRow, type Names } from '@/domain/intake/takeIn'
import { useChoices, type Choices } from '@/domain/intake/useInbox'
import { cn } from '@/shared/lib/cn'
import { tagOf, type DocSet, type Target } from '@/shared/lib/docView'
import { MONTHS, TZ, fmtTime } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Press } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Fault } from '@/shared/ui/Fault'
import { Field, ReadOnly } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { ACTED, NEEDED, PICKED, bodyOf, changeText, startOf, statusLine, whenOf } from './draftText'
import { FieldFix } from './FieldFix'

const TITLE: Record<string, string> = { Order: 'Order details', Property: 'Property', People: 'People' }

const NAME: Record<FieldKey, string> = {
  client: 'Client',
  file: 'Client file number',
  product: 'Product',
  due: 'Turnaround',
  address: 'Property address',
  county: 'County and state',
  parcel: 'Parcel number',
  sellers: 'Sellers / owners',
  buyers: 'Buyers / borrowers',
  lender: 'Lender',
  legal: 'Legal description',
}

const WIDE = new Set<FieldKey>(['address', 'sellers', 'legal'])

const dayMonth = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()] ?? ''}`

type Point = (t: Target | null, show?: boolean) => void

function Tag({ t, set, onPoint }: { t: Target | null; set: DocSet | null; onPoint: Point }) {
  const text = tagOf(t, set)
  if (!t || !text) return null
  return (
    <Press label={`${text}: show where this was read`} className="tf-badge tf-badge--secondary hover:bg-surface3" onClick={() => onPoint(t, true)}>
      {text}
    </Press>
  )
}

const named = (key: FieldKey): ReactNode =>
  NEEDED.has(key) ? (
    <>
      {NAME[key]}
      <span aria-hidden="true"> *</span>
      <span className="tf-sr-only"> (required)</span>
    </>
  ) : (
    NAME[key]
  )

function Control({ row, draft, choices, names, onFix }: { row: FieldRow; draft: WireDraft; choices: Choices; names: Names; onFix: (body: DraftChange) => Promise<string | null> }) {
  const start = startOf(row.key, draft)
  const [text, setText] = useState(start)
  const [fault, setFault] = useState<string | null>(null)
  const send = (value: string) => {
    if (value === start) return
    const body = bodyOf(row.key, value)
    if (typeof body === 'string') return setFault(body)
    setFault(null)
    void onFix(body).then(setFault)
  }
  const list = PICKED.has(row.key) ? choices[row.key as keyof Choices] : []
  const own = start && !list.some(([v]) => v === start) ? [[start, row.key in names ? names[row.key as keyof Names](start) : start] as const] : []
  const control = PICKED.has(row.key) ? (
    <Select
      field
      value={text}
      onChange={(v) => {
        setText(v)
        send(v)
      }}
      options={[['', 'Select...'], ...own, ...list]}
    />
  ) : row.key === 'legal' ? (
    <Textarea field value={text} onChange={(e) => setText(e.target.value)} onBlur={() => send(text)} />
  ) : (
    <Input
      field
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => send(text)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        send(text)
      }}
    />
  )
  return (
    <>
      {control}
      <Fault text={fault} />
    </>
  )
}

export function DraftSheet({
  draft,
  rows,
  set,
  names,
  server,
  lit,
  busy,
  docs,
  onPoint,
  onFix,
}: {
  draft: WireDraft
  rows: readonly FieldRow[]
  set: DocSet | null
  names: Names
  server: boolean
  lit: string | null
  busy: boolean
  docs: ReactNode
  onPoint: Point
  onFix: (body: DraftChange) => Promise<string | null>
}) {
  const choices = useChoices()
  const open = draft.status === 'ready' || draft.status === 'needs_review'
  const left = rows.filter((r) => isProblem(r.state)).length
  const like = open ? draft.duplicate_of_order_number : null
  const made = draft.duplicate_of_order_created_at
  const m = draft.message

  const box = (r: FieldRow) => {
    const problem = open && isProblem(r.state)
    const marks = (
      <span className="flex flex-wrap items-center gap-1.5">
        {problem ? <Chip kind="r">Check</Chip> : ACTED.has(r.state) ? <Chip kind="v">✓ Checked</Chip> : null}
        <Tag t={r.target} set={set} onPoint={onPoint} />
      </span>
    )
    const point = { onPointerEnter: () => onPoint(r.target), onFocus: () => onPoint(r.target) }
    const ring = cn('rounded-ctl', problem && 'bg-warning-soft p-2', lit === r.key && 'ring-2 ring-primary')
    if (problem)
      return (
        <div key={r.key} className={cn('tf-field', ring)} style={{ gridColumn: '1/-1' }} {...point}>
          <span className="tf-label flex flex-wrap items-center gap-2">
            {named(r.key)}
            {marks}
          </span>
          <FieldFix row={r} draft={draft} set={set} busy={busy} onPoint={onPoint} onDone={onFix} />
        </div>
      )
    const value = r.state === 'left_for_searcher' && !r.value ? 'Left for the searcher to find' : r.value
    return (
      <div key={r.key} className={ring} style={WIDE.has(r.key) ? { gridColumn: '1/-1' } : undefined} {...point}>
        <Field label={named(r.key)} hint={r.target || ACTED.has(r.state) ? marks : undefined}>
          {open ? (
            <Control key={`${draft.id}-${r.key}-${startOf(r.key, draft)}`} row={r} draft={draft} choices={choices} names={names} onFix={onFix} />
          ) : (
            <div className="tf-input flex h-auto min-h-(--ctl-h) items-center border-dashed bg-surface3 py-2">
              <ReadOnly>{value ?? <span className="text-ink2">Not given</span>}</ReadOnly>
            </div>
          )}
        </Field>
      </div>
    )
  }

  return (
    <div className="min-w-0">
      <p className="text-13 break-words text-ink2">
        {m.from_address} · {fmtTime(whenOf(m.received_at, server))} {TZ}
        {m.attachments.length ? ` · ${m.attachments.length} attached` : ''}
      </p>
      {m.attachments_dropped ? (
        <p className="text-13 text-ink2">
          {m.attachments_dropped} attachment{m.attachments_dropped === 1 ? ' was' : 's were'} too large or not allowed, and not kept.
        </p>
      ) : null}
      <h2 className="mt-1 text-xl font-semibold break-words">{placeOf(draft) ?? m.subject ?? 'No address read'}</h2>
      <p className={cn('mt-1 text-sm', left || like ? 'text-warning-text' : 'text-ink2')}>{statusLine(draft, open ? left : 0)}</p>
      <div className="mt-3 mb-4">{docs}</div>
      {like ? (
        <Banner tone="warning" title={`Looks like order ${like}${made ? `, created ${dayMonth(whenOf(made, server))}` : ''}.`}>
          {changeText(draft, names)}
        </Banner>
      ) : null}
      {GROUPS.map((g) => (
        <section key={g.title} aria-label={TITLE[g.title]} className="border-t border-border py-4">
          <h3 className="tf-heading mb-3">{TITLE[g.title]}</h3>
          <div className="grid gap-4 @min-[34rem]:grid-cols-2">{rows.filter((r) => g.keys.includes(r.key) || (g.title === 'Property' && r.key === 'legal')).map(box)}</div>
        </section>
      ))}
      <section aria-label="Client instructions" className="border-t border-border py-4">
        <h3 className="tf-heading mb-3">Client instructions</h3>
        <p className="tf-label mb-1.5">
          Instructions to the searcher{draft.instructions.length ? <span className="font-normal text-ink2"> · these stay at the top of the order page</span> : null}
        </p>
        <div className="grid min-h-20 gap-1 rounded-ctl border border-(--field) bg-card px-3 py-2">
          {draft.instructions.length ? (
            draft.instructions.map((ins, i) => {
              const t = targetOf(`instruction-${i}`, 'This instruction', ins.source)
              return (
                <div key={i} className={cn('flex flex-wrap items-center gap-2 rounded-xs', lit === t.key && 'ring-2 ring-primary')} onPointerEnter={() => onPoint(t)} onFocus={() => onPoint(t)}>
                  <span className="min-w-0 flex-1 basis-60 break-words">{ins.text}</span>
                  {ins.only_in_email ? <Chip kind="r">Only in the email</Chip> : null}
                  <Tag t={t} set={set} onPoint={onPoint} />
                </div>
              )
            })
          ) : (
            <span className="text-ink2">None on the form or in the email</span>
          )}
        </div>
      </section>
    </div>
  )
}

