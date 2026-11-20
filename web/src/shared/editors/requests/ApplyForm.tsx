import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Fault } from '@/shared/ui/Fault'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { NOTE_TONE } from './noteTone'
import { Btn } from '@/shared/ui/Button'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Radio, Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { LeaveSummary } from './LeaveSummary'
import { iso, parseIso, TZ2 } from '@/shared/lib/format'
import { addDays, dayLabel, istDay } from '@/shared/lib/ist'
import { wallNow } from '@/shared/lib/clock'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeavePreview, useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { daysText, plural, previewBody, previewNotes, previewReady, requestBody, requestProblem, type RequestInput } from '@/domain/leave/leave.map'
import { blockedBy } from '@/shared/lib/buttonProps'

const asDay = (d: Date | null): string => (d ? iso(d) : '')

export function ApplyForm({ start, cancelLabel = 'Cancel', onDone, onCancel }: { start?: string; cancelLabel?: string; onDone: (m: ToastSpec) => void; onCancel: () => void }) {
  const book = useLeaveBook()
  const writes = useLeaveWrites()
  const busy = useLeaveWritesPending()
  const earliest = book.policy ? addDays(istDay(wallNow()), book.policy.notice_days) : istDay(wallNow())
  const first = start ?? earliest
  const usable = book.types.filter((t) => !t.is_comp_off || book.balances?.balances.some((b) => b.leave_type_id === t.id && Number(b.left) > 0))
  const [v, setV] = useState<RequestInput>({ typeId: usable[0]?.id ?? '', from: first, to: first, half: '', reason: '', cover: '', document: '' })
  const [fault, setFault] = useState<string | null>(null)
  const set = <K extends keyof RequestInput>(k: K, x: RequestInput[K]) => setV((p) => ({ ...p, [k]: x }))
  const type = book.types.find((t) => t.id === v.typeId)
  const preview = useLeavePreview(previewReady(v) ? previewBody(v) : null)
  const p = preview.data
  const notes = p && type ? previewNotes(p, type.name) : []
  const halfOk = !!type?.half_day_allowed && !!book.policy?.allows_half_days

  const send = async () => {
    const problem = requestProblem(v)
    if (problem) return setFault(problem)
    if (p && !p.allowed) return setFault(p.problems[0]?.detail || 'The server will not take this request as it stands.')
    if (p?.needs_cover_reason && !v.cover.trim()) return setFault('Say how the department will manage, because cover would fall below the minimum.')
    if (p?.needs_document && !v.document.trim()) return setFault('This kind of leave needs a document reference.')
    const out = await writes.file(requestBody(v))
    if (out.error) return setFault(out.error)
    onDone({ title: 'Sent for approval', rec: `${type?.name ?? 'Leave'}, ${dayLabel(v.from)}`, ...(p ? { text: `${plural(p.days, 'day')} counted.` } : {}) })
  }

  if (!book.types.length) return <Note>No kinds of leave are set up yet. A company admin can add them under Leave, Policy.</Note>

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void send() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Kind of leave" as="group" id="lvKind" wide>
          <div className="tf-choices" role="radiogroup" aria-labelledby="lvKind">
            {usable.map((t) => {
              const b = book.balances?.balances.find((x) => x.leave_type_id === t.id)
              return (
                <Radio
                  key={t.id}
                  field
                  name="leave-kind"
                  card={{ title: t.name, detail: b ? `${daysText(b.left)} ${t.is_comp_off ? 'in hand' : 'left'}` : undefined }}
                  checked={v.typeId === t.id}
                  onChange={() => set('typeId', t.id)}
                />
              )
            })}
          </div>
        </Field>
        <Field label="Length">
          <Select
            label="Length"
            value={v.half === '' ? 'full' : v.half}
            onChange={(x) => {
              const half = x === 'full' ? '' : (x)
              setV((q) => ({ ...q, half, to: half ? q.from : q.to }))
            }}
            options={[['full', 'Whole days'], ...(halfOk ? ([['first', 'First half of the day'], ['second', 'Second half of the day']] as const) : [])]}
          />
        </Field>
        <Field label="From">
          <DatePicker label="From" zone={TZ2} value={v.from ? parseIso(v.from) : null} onChange={(d) => setV((q) => ({ ...q, from: asDay(d), to: q.half || q.to < asDay(d) ? asDay(d) : q.to }))} />
        </Field>
        <Field label="To">
          <DatePicker label="To" zone={TZ2} value={v.to ? parseIso(v.to) : null} disabled={v.half !== ''} onChange={(d) => set('to', asDay(d))} />
        </Field>
        <Field label="Why" wide>
          <Textarea label="Why" value={v.reason} onChange={(e) => set('reason', e.target.value)} />
        </Field>
        {p?.needs_cover_reason ? (
          <Field label="How will the department manage" wide>
            <Textarea label="How will the department manage" value={v.cover} onChange={(e) => set('cover', e.target.value)} />
          </Field>
        ) : null}
        {p?.needs_document ? (
          <Field label="Document reference" wide>
            <Input label="Document reference" value={v.document} onChange={(e) => set('document', e.target.value)} />
          </Field>
        ) : null}
      </Fields>
      {p ? <Note top={8}>Weekly offs and holidays are not counted.</Note> : null}
      {preview.isError ? <Note top={10}>The server could not check this request yet. You can still send it and it will be checked then.</Note> : null}
      {notes.filter((n) => n.kind !== 'v').map((n, i) => (
        <Banner key={i} tone={NOTE_TONE[n.kind]} {...(n.title ? { title: n.title } : {})} top={8}>
          {n.body}
        </Banner>
      ))}
      <FormActions>
        <LeaveSummary
          days={p ? `${daysText(p.days)} day${Number(p.days) === 1 ? '' : 's'}` : 'Pick the days'}
          left={p && p.remaining !== null ? `${daysText(p.remaining)} days` : null}
          unpaid={p ? `${daysText(p.unpaid_days)} days` : ''}
          bad={!!p && Number(p.unpaid_days) > 0}
        />
        <Btn variant="outline" onClick={onCancel}>
          {cancelLabel}
        </Btn>
        <Btn submit busy={busy} {...blockedBy(p && !p.allowed && (p.problems[0]?.detail || 'The server will not take this request as it stands.'))}>
          Send
        </Btn>
      </FormActions>
    </form>
  )
}
