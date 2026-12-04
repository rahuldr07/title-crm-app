import { useState, type KeyboardEvent } from 'react'
import type { DraftChange, WireDraft } from '@/domain/intake/intake.api'
import type { FieldRow } from '@/domain/intake/takeIn'
import { useChoices, type Choices } from '@/domain/intake/useInbox'
import type { Box, DocPage, DocSet, Target } from '@/shared/lib/docView'
import { Btn, Press } from '@/shared/ui/Button'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Fault } from '@/shared/ui/Fault'
import { Input } from '@/shared/ui/Input'
import { NEEDED, PICKED, bodyOf, confirmOf, startOf } from './draftText'

const MARGIN = 0.02
const pct = (n: number) => `${Math.round(n * 1000) / 10}%`

function Piece({ page, box }: { page: DocPage; box: Box | null }) {
  const [x0, y0, x1, y1] = box ? [Math.max(0, box[0] - MARGIN), Math.max(0, box[1] - MARGIN), Math.min(1, box[2] + MARGIN), Math.min(1, box[3] + MARGIN)] : [0, 0, 1, 1]
  const w = x1 - x0
  const h = y1 - y0
  return (
    <div aria-hidden="true" className="relative mb-2 overflow-hidden rounded-xs border border-border bg-paper text-paper-ink" style={{ aspectRatio: (w * page.ratio) / h }}>
      <div className="@container absolute" style={{ width: pct(1 / w), aspectRatio: page.ratio, left: pct(-x0 / w), top: pct(-y0 / h) }}>
        {page.image ? (
          <img src={page.image} alt="" className="absolute inset-0 size-full" />
        ) : (
          page.lines.map((l, i) => (
            <span key={i} className="absolute text-[length:2.2cqi] leading-tight" style={{ left: pct(l.b[0]), top: pct(l.b[1]), width: pct(l.b[2] - l.b[0]), height: pct(l.b[3] - l.b[1]) }}>
              {l.t}
            </span>
          ))
        )}
      </div>
    </div>
  )
}

const pageOf = (t: Target | null, set: DocSet | null): DocPage | undefined => {
  const doc = set?.docs.find((d) => d.id === t?.document)
  return doc?.pages.find((p) => p.number === t?.page) ?? set?.docs.find((d) => d.kind === 'form')?.pages.find((p) => p.scanned)
}

const LEAD: Record<string, string> = {
  unsure: 'Hard to read. Compare with this piece of the form, enlarged:',
  missing: 'Left blank on the order form.',
  unreadable: 'This page is a scan and could not be read here. Type what you see.',
}

const HINT: Partial<Record<FieldRow['key'], string>> = {
  address: 'Street, city, state and ZIP, with commas between them.',
  sellers: 'Put a ; between names.',
  buyers: 'Put a ; between names.',
}

export function FieldFix({
  row,
  draft,
  set,
  onDone,
  onPoint,
  onCancel,
  busy,
}: {
  row: FieldRow
  draft: WireDraft
  set: DocSet | null
  onDone: (body: DraftChange) => Promise<string | null>
  onPoint: (t: Target) => void
  onCancel?: () => void
  busy: boolean
}) {
  const choices = useChoices()
  const start = startOf(row.key, draft)
  const [text, setText] = useState(row.state === 'unsure' || onCancel ? start : '')
  const [fault, setFault] = useState<string | null>(null)
  const send = (body: DraftChange | string) => {
    if (typeof body === 'string') return setFault(body)
    void onDone(body).then(setFault)
  }
  const save = () => {
    if (row.state === 'unsure' && text === start) return send(confirmOf(row, draft))
    if (!text.trim() && !onCancel) return setFault(`Type the ${row.label.toLowerCase()} first, or choose another way below.`)
    send(bodyOf(row.key, text))
  }
  const enter = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
    e.preventDefault()
    save()
  }
  const piece = row.state === 'unsure' || row.state === 'unreadable' ? pageOf(row.target, set) : undefined
  const other = (doc: string) => set?.docs.find((d) => d.id === doc)?.tab.toLowerCase() ?? 'another document'

  if (row.state === 'conflict')
    return (
      <div data-fix="" className="mt-1 scroll-mt-[calc(var(--topbar-height)+--spacing(4))] scroll-mb-[calc(var(--actions-h,0rem)+--spacing(4))]">
        <p className="mb-2 text-sm">The form and the email say different things. Pick the right one.</p>
        <div className="flex flex-wrap gap-2">
          {row.options.map((o) => (
            <Press
              key={o.from + o.value}
              label={`${o.from === 'email' ? 'The email says' : 'The form says'} ${o.value}`}
              busy={busy}
              className="flex min-h-11 flex-col items-start rounded-ctl border border-control bg-card px-3 py-2 text-left hover:bg-surface2"
              onPointerEnter={() => onPoint(o.target)}
              onFocus={() => onPoint(o.target)}
              onClick={() => send(o.change)}
            >
              <span className="text-13 text-ink2">{o.from === 'email' ? 'The email says' : 'The form says'}</span>
              <span className="text-15 font-semibold">{o.value}</span>
            </Press>
          ))}
        </div>
        <Fault text={fault} />
      </div>
    )

  const picked = PICKED.has(row.key)
  const control = picked ? (
    <Select label={row.label} value={text} onChange={setText} options={[['', `Choose the ${row.label.toLowerCase()}`], ...choices[row.key as keyof Choices]]} className="min-w-0 flex-1" />
  ) : row.key === 'legal' ? (
    <Textarea label={row.label} value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1" />
  ) : (
    <Input label={row.label} value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1" />
  )
  return (
    <div data-fix="" className="mt-1 scroll-mt-[calc(var(--topbar-height)+--spacing(4))] scroll-mb-[calc(var(--actions-h,0rem)+--spacing(4))]" onKeyDown={enter}>
      {onCancel ? null : <p className="mb-2 text-sm">{LEAD[row.state] ?? ''}</p>}
      {piece ? (
        <div className="mb-2 max-h-80 overflow-y-auto">
          <Piece page={piece} box={row.state === 'unsure' ? (row.target?.box ?? null) : null} />
        </div>
      ) : null}
      {row.options.map((o) => (
        <Press
          key={o.value}
          label={`Found in the ${other(o.target.document)}. Use this? ${o.value}`}
          busy={busy}
          className="mb-2 flex min-h-11 flex-col items-start rounded-ctl border border-control bg-card px-3 py-2 text-left hover:bg-surface2"
          onPointerEnter={() => onPoint(o.target)}
          onFocus={() => onPoint(o.target)}
          onClick={() => send(o.change)}
        >
          <span className="text-13 text-ink2">Found in the {other(o.target.document)}. Use this?</span>
          <span className="text-15 font-semibold">{o.value}</span>
        </Press>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {control}
        <Btn size="sm" busy={busy} onClick={save}>
          {row.state === 'unsure' ? 'Confirm' : 'Save'}
        </Btn>
        {onCancel ? (
          <Btn size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Btn>
        ) : (row.state === 'missing' || row.state === 'unreadable') && !NEEDED.has(row.key) ? (
          <Btn size="sm" variant="outline" busy={busy} onClick={() => send({ leave_for_searcher: [...row.wire] })}>
            Leave for the searcher
          </Btn>
        ) : null}
      </div>
      {HINT[row.key] ? <p className="mt-1 text-13 text-ink2">{HINT[row.key]}</p> : null}
      <Fault text={fault} />
    </div>
  )
}
