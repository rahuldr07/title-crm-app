import { useState } from 'react'
import type { DraftChange, IntakeEvent, WireDraft } from '@/domain/intake/intake.api'
import { problemLine } from '@/domain/intake/history'
import { GROUPS, batchOf, isProblem, placeOf, targetOf, type FieldKey, type FieldRow, type Names } from '@/domain/intake/takeIn'
import { cn } from '@/shared/lib/cn'
import { tagOf, type DocSet, type Target } from '@/shared/lib/docView'
import { MONTHS, TZ, fmtTime } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Press } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { IntakeHistory } from '@/shared/ui/IntakeHistory'
import { ACTED, changeText, statusLine, whenOf } from './draftText'
import { FieldFix } from './FieldFix'

const SHOWN: Record<string, string> = { conflict: 'Two different answers', missing: 'Missing', unreadable: 'Could not be read' }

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

export function DraftSheet({
  draft,
  history,
  rows,
  set,
  place,
  names,
  server,
  lit,
  busy,
  onPoint,
  onFix,
}: {
  draft: WireDraft
  history: readonly IntakeEvent[]
  rows: readonly FieldRow[]
  set: DocSet | null
  place: string
  names: Names
  server: boolean
  lit: string | null
  busy: boolean
  onPoint: Point
  onFix: (body: DraftChange) => Promise<string | null>
}) {
  const [editing, setEditing] = useState<FieldKey | null>(null)
  const open = draft.status === 'ready' || draft.status === 'needs_review'
  const left = rows.filter((r) => isProblem(r.state)).length
  const like = open ? draft.duplicate_of_order_number : null
  const made = draft.duplicate_of_order_created_at
  const m = draft.message

  const line = (r: FieldRow) => {
    const problem = open && isProblem(r.state)
    const value = r.state === 'left_for_searcher' && !r.value ? 'Left for the searcher to find' : problem && r.state !== 'unsure' ? (SHOWN[r.state] ?? r.value) : r.value
    return (
      <div
        key={r.key}
        className={cn('grid gap-x-3 gap-y-1 rounded-ctl px-3 py-2 @min-[34rem]:grid-cols-[9rem_minmax(0,1fr)_auto]', problem && 'bg-warning-soft', lit === r.key && 'ring-2 ring-primary')}
        onPointerEnter={() => onPoint(r.target)}
        onFocus={() => onPoint(r.target)}
      >
        <span className="pt-0.5 text-13 text-ink2">{r.label}</span>
        <span className={cn('min-w-0 break-words', value ? 'text-lg font-medium' : 'text-ink2')}>{value ?? 'Not given'}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {problem ? <Chip kind="r">Check</Chip> : ACTED.has(r.state) ? <Chip kind="v">✓ Checked</Chip> : null}
          <Tag t={r.target} set={set} onPoint={onPoint} />
          {open && !problem && editing !== r.key ? (
            <Btn size="sm" variant="ghost" aria-label={`Edit ${r.label}`} onClick={() => setEditing(r.key)}>
              Edit
            </Btn>
          ) : null}
        </span>
        {open && (problem || editing === r.key) ? (
          <div className="@min-[34rem]:col-span-3">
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
      </div>
    )
  }

  return (
    <div className="min-w-0">
      <p className="text-13 break-words text-ink2">
        {place}{batchOf(draft) ? ` · ${batchOf(draft)}` : ''} · from {m.from_address}
        {draft.ordered_by_address && draft.ordered_by_address !== m.from_address ? ` · ordered by ${draft.ordered_by_name ?? draft.ordered_by_address}` : ''} · {fmtTime(whenOf(m.received_at, server))} {TZ} · {m.attachments.length} attached
      </p>
      {draft.client_via === 'forward' ? <p className="text-13 text-ink2">Matched from a forwarded mail</p> : null}
      {m.attachments_dropped ? (
        <p className="text-13 text-ink2">
          {m.attachments_dropped} attachment{m.attachments_dropped === 1 ? ' was' : 's were'} too large or not allowed, and not kept.
        </p>
      ) : null}
      <h2 className="mt-1 text-xl font-semibold break-words">{placeOf(draft) ?? m.subject ?? 'No address read'}</h2>
      <p className={cn('mt-1 mb-4 text-sm', left || like || (open && draft.kind !== 'new_order') ? 'text-warning-text' : 'text-success-text')}>
        {statusLine(draft, open ? left : 0)}
      </p>
      {draft.problem ? <Banner tone="warning" title={problemLine(draft.problem, history)} /> : null}
      {like ? (
        <Banner tone="warning" title={`Looks like order ${like}${made ? `, created ${dayMonth(whenOf(made, server))}` : ''}.`}>
          {changeText(draft, names)}
        </Banner>
      ) : null}
      {GROUPS.map((g) => (
        <section key={g.title} aria-label={g.title} className="mb-4">
          <h3 className="tf-eyebrow mb-1 px-3">{g.title}</h3>
          {rows.filter((r) => g.keys.includes(r.key) || (g.title === 'Property' && r.key === 'legal')).map(line)}
        </section>
      ))}
      <section aria-label="Client instructions" className="mb-4">
        <h3 className="tf-eyebrow mb-1 px-3">
          Client instructions{draft.instructions.length ? <span className="font-normal"> · these stay at the top of the order page</span> : null}
        </h3>
        {draft.instructions.length ? (
          draft.instructions.map((ins, i) => {
            const t = targetOf(`instruction-${i}`, 'This instruction', ins.source)
            return (
              <div key={i} className={cn('flex flex-wrap items-center gap-2 rounded-ctl px-3 py-2', lit === t.key && 'ring-2 ring-primary')} onPointerEnter={() => onPoint(t)} onFocus={() => onPoint(t)}>
                <span className="min-w-0 flex-1 basis-60 break-words">{ins.text}</span>
                {ins.only_in_email ? <Chip kind="r">Only in the email</Chip> : null}
                <Tag t={t} set={set} onPoint={onPoint} />
              </div>
            )
          })
        ) : (
          <p className="px-3 py-2 text-ink2">None on the form or in the email</p>
        )}
      </section>
      <section aria-label="History of this mail" className="mb-4">
        <h3 className="tf-eyebrow mb-1 px-3">History</h3>
        <div className="px-3">
          <IntakeHistory events={history} from={m.from_address} />
        </div>
      </section>
    </div>
  )
}
