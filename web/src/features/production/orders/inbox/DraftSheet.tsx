import { useState, type ReactNode } from 'react'
import type { DraftChange, IntakeEvent, WireDraft } from '@/domain/intake/intake.api'
import { problemLine, stepLine } from '@/domain/intake/history'
import { GROUPS, batchOf, chipOf, isProblem, placeOf, targetOf, type FieldKey, type FieldRow, type Names } from '@/domain/intake/takeIn'
import { cn } from '@/shared/lib/cn'
import { tagOf, type DocSet } from '@/shared/lib/docView'
import { MONTHS, TZ, fmtTime } from '@/shared/lib/format'
import { dayLabel, istClock, istDay, zoneLabel } from '@/shared/lib/ist'
import { Banner } from '@/shared/ui/Banner'
import { IconButton, Press } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Timeline } from '@/shared/ui/DetailList'
import { Icon } from '@/shared/ui/Icon'
import { Row, Tag, type Point } from '@/features/production/orders/detail/rows'
import { common } from '@/features/production/orders/detail/orderForm'
import { ACTED, changeText, statusLine, whenOf } from './draftText'
import { FieldFix } from './FieldFix'

const SHOWN: Record<string, string> = { conflict: 'Two different answers', missing: 'Missing', unreadable: 'Could not be read' }

const PERSON = new Set(['changed', 'reopened', 'retried', 'dismissed'])

const dayMonth = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()] ?? ''}`

function History({ events, from, open }: { events: readonly IntakeEvent[]; from: string; open: boolean }) {
  const steps = events.map((e) => ({ e, ...stepLine(e, from) }))
  const shown = steps.filter((s, i) => {
    const last = steps.slice(0, i).findLast((p) => p.e.step === 'checked' || PERSON.has(p.e.step))
    return s.e.step !== 'checked' || last?.e.step !== 'checked' || last.text !== s.text
  })
  const days = new Map<string, typeof shown>()
  for (const s of shown) {
    const day = istDay(new Date(s.e.at))
    days.set(day, [...(days.get(day) ?? []), s])
  }
  return (
    <details open={open || steps.some((s) => s.tone === 'bad')} className="mt-4 px-2">
      <summary className="tf-eyebrow cursor-pointer">History · {shown.length} {shown.length === 1 ? 'step' : 'steps'}</summary>
      {shown.length ? (
        [...days].map(([day, list]) => (
          <section key={day} aria-label={dayLabel(day)}>
            <p className="mt-2 text-13 text-ink2">
              {dayLabel(day)} · {zoneLabel()}
            </p>
            <Timeline entries={list.map((s, i) => ({ id: `${i}-${s.e.at}`, when: istClock(s.e.at), who: s.text, what: null, tone: s.tone }))} />
          </section>
        ))
      ) : (
        <p className="tf-muted mt-2">Nothing has been recorded for this mail yet.</p>
      )}
    </details>
  )
}

export function DraftSheet({
  draft,
  history,
  rows,
  set,
  names,
  server,
  lit,
  busy,
  form,
  onPoint,
  onFix,
}: {
  draft: WireDraft
  history: readonly IntakeEvent[]
  rows: readonly FieldRow[]
  set: DocSet | null
  names: Names
  server: boolean
  lit: string | null
  busy: boolean
  form: ReactNode
  onPoint: Point
  onFix: (body: DraftChange) => Promise<string | null>
}) {
  const [editing, setEditing] = useState<FieldKey | null>(null)
  const open = draft.status === 'ready' || draft.status === 'needs_review'
  const left = rows.filter((r) => isProblem(r.state)).length
  const like = open ? draft.duplicate_of_order_number : null
  const made = draft.duplicate_of_order_created_at
  const m = draft.message
  const chip = chipOf(draft)
  const source = common(rows.flatMap((r) => tagOf(r.target, set) ?? []))
  const first = rows.find((r) => source && tagOf(r.target, set) === source)?.target
  const todo = open ? draft.reading === 'reading' || !!left || !!like || draft.kind !== 'new_order' : draft.status === 'dismissed'
  const meta = [
    draft.client_id ? names.client(draft.client_id) : null,
    `from ${m.from_address}`,
    draft.ordered_by_address && draft.ordered_by_address !== m.from_address ? `ordered by ${draft.ordered_by_name ?? draft.ordered_by_address}` : null,
    `${fmtTime(whenOf(m.received_at, server))} ${TZ}`,
    batchOf(draft),
    `${m.attachments.length} attached`,
  ]

  const line = (r: FieldRow) => {
    const problem = open && isProblem(r.state)
    const value = r.state === 'left_for_searcher' && !r.value ? 'Left for the searcher to find' : problem && r.state !== 'unsure' ? (SHOWN[r.state] ?? r.value) : r.value
    const tag = tagOf(r.target, set)
    return (
      <Row key={r.key} t={r.target} lit={lit} onPoint={onPoint} className={problem && 'bg-warning-soft hover:bg-warning-soft'}>
        <span className="w-26 flex-none text-13 text-ink2">{r.label}</span>
        <span className={cn('min-w-0 flex-1 basis-32 break-words', value ? 'font-medium' : 'text-ink2')}>{value ?? 'Not given'}</span>
        <span className="flex items-center gap-1">
          {problem ? <Chip kind="r">Check</Chip> : ACTED.has(r.state) ? <Chip kind="v">✓ Checked</Chip> : null}
          {tag && tag !== source ? <Tag t={r.target} set={set} onPoint={onPoint} /> : null}
          {open && !problem && editing !== r.key ? (
            <IconButton
              size="icon"
              label={`Edit ${r.label}`}
              className="h-7 w-7 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
              onClick={() => setEditing(r.key)}
            >
              <Icon name="pencil" />
            </IconButton>
          ) : null}
        </span>
        {open && (problem || editing === r.key) ? (
          <div className="basis-full pb-2">
            <FieldFix
              row={r}
              draft={draft}
              set={set}
              busy={busy}
              onPoint={onPoint}
              onDone={async (body) => {
                const no = await onFix(body)
                if (!no) setEditing(null)
                return no
              }}
              {...(problem ? {} : { onCancel: () => setEditing(null) })}
            />
          </div>
        ) : null}
      </Row>
    )
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-xl font-semibold break-words">{placeOf(draft) ?? m.subject ?? 'No address read'}</h2>
        <Chip kind={chip.tone}>{chip.text}</Chip>
      </div>
      <p className="mt-1 text-13 break-words text-ink2">{meta.filter(Boolean).join(' · ')}</p>
      {draft.client_via === 'forward' ? <p className="text-13 text-ink2">Matched from a forwarded mail</p> : null}
      {m.attachments_dropped ? (
        <p className="text-13 text-ink2">
          {m.attachments_dropped} attachment{m.attachments_dropped === 1 ? ' was' : 's were'} too large or not allowed, and not kept.
        </p>
      ) : null}
      {todo ? <p className={cn('mt-1 text-sm', open ? 'text-warning-text' : 'text-ink2')}>{statusLine(draft, open ? left : 0)}</p> : null}
      <div className="mt-3">
        {draft.problem ? <Banner tone="warning" title={problemLine(draft.problem, history)} /> : null}
        {like ? (
          <Banner tone="warning" title={`Looks like order ${like}${made ? `, created ${dayMonth(whenOf(made, server))}` : ''}.`}>
            {changeText(draft, names)}
          </Banner>
        ) : null}
      </div>
      <Card>
        <CardHead title="Order details" actions={form} />
        <CardBody>
          {source && first ? (
            <Press label={`Read from ${source}: show where this was read`} className="px-2 text-13 text-ink2 hover:underline" onClick={() => onPoint(first, true)}>
              Read from {source}
            </Press>
          ) : null}
          <div className="@container">
            <div className="grid gap-x-6 gap-y-3 @min-[40rem]:grid-cols-2">
              {GROUPS.map((g) => (
                <section key={g.title} aria-label={g.title} className="min-w-0">
                  <h3 className="tf-eyebrow px-2">{g.title}</h3>
                  {rows.filter((r) => g.keys.includes(r.key) || (g.title === 'Property' && r.key === 'legal')).map(line)}
                </section>
              ))}
              <section aria-label="Client instructions" className="min-w-0">
                <h3 className="tf-eyebrow px-2">Client instructions</h3>
                {draft.instructions.length ? (
                  draft.instructions.map((ins, i) => {
                    const t = targetOf(`instruction-${i}`, 'This instruction', ins.source)
                    const tag = tagOf(t, set)
                    return (
                      <Row key={i} t={t} lit={lit} onPoint={onPoint}>
                        <span className="min-w-0 flex-1 basis-40 break-words">{ins.text}</span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          {ins.only_in_email ? <Chip kind="r">Only in the email</Chip> : tag && tag !== source ? <Tag t={t} set={set} onPoint={onPoint} /> : null}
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
          <History events={history} from={m.from_address} open={!!draft.problem} />
        </CardBody>
      </Card>
    </div>
  )
}
