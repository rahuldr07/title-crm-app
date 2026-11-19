import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Checkbox, Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { iso, parseIso, TZ2 } from '@/shared/lib/format'
import { zoneLabel } from '@/shared/lib/ist'
import type { CorrectionKindCode } from '@/domain/attendance/attendance.api'
import { PLACES, type Place } from '@/domain/attendance/place'
import { CORRECTION_KIND, correctionBody, correctionProblem, overtimeProblem, swapProblem } from '@/domain/attendance/attendance.map'
import { useAttendanceWrites, useAttendanceWritesPending, istToday } from '@/domain/attendance/useAttendanceServer'

const asDay = (d: Date | null): string => (d ? iso(d) : '')

function Shell({ fault, children, cancelLabel = 'Cancel', onCancel, onSend, send }: { fault: string | null; children: React.ReactNode; cancelLabel?: string | undefined; onCancel: () => void; onSend: () => void; send: string }) {
  const busy = useAttendanceWritesPending()
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        onSend()
      }}
    >
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      {children}
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          {cancelLabel}
        </Btn>
        <Btn submit busy={busy}>
          {send}
        </Btn>
      </FormActions>
    </form>
  )
}

export function CorrectionForm({ cancelLabel, onDone, onCancel }: { cancelLabel?: string; onDone: (m: string) => void; onCancel: () => void }) {
  const writes = useAttendanceWrites()
  const [v, setV] = useState({ day: '', kind: 'missed_out' as CorrectionKindCode, inAt: '', outAt: '', outNextDay: false, place: '' as Place | '', reason: '' })
  const [fault, setFault] = useState<string | null>(null)
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((p) => ({ ...p, [k]: x }))
  const send = async () => {
    const problem = correctionProblem(v, istToday())
    if (problem) return setFault(problem)
    const out = await writes.correct(correctionBody(v))
    if (out.error) return setFault(out.error)
    onDone('Correction sent for approval')
  }
  return (
    <Shell fault={fault} cancelLabel={cancelLabel} onCancel={onCancel} onSend={() => void send()} send="Send">
      <Fields>
        <Field label="Which day">
          <DatePicker label="Which day" zone={TZ2} value={v.day ? parseIso(v.day) : null} onChange={(d) => set('day', asDay(d))} />
        </Field>
        <Field label="What went wrong">
          <Select label="What went wrong" value={v.kind} onChange={(k) => set('kind', k)} options={(Object.keys(CORRECTION_KIND) as CorrectionKindCode[]).map((k) => [k, CORRECTION_KIND[k]] as const)} />
        </Field>
        {v.kind !== 'missed_out' ? (
          <Field label={`You arrived at (${zoneLabel()}, 24 hour)`}>
            <Input label="You arrived at" value={v.inAt} onChange={(e) => set('inAt', e.target.value)} placeholder="09:30" mono />
          </Field>
        ) : null}
        {v.kind !== 'missed_in' ? (
          <Field label={`You left at (${zoneLabel()}, 24 hour)`}>
            <Input label="You left at" value={v.outAt} onChange={(e) => set('outAt', e.target.value)} placeholder="18:30" mono />
            <Checkbox label="Left the next day" checked={v.outNextDay} onChange={(e) => set('outNextDay', e.target.checked)} />
          </Field>
        ) : null}
        <Field label="Where you worked">
          <Select label="Where you worked" value={v.place} onChange={(p) => set('place', p)} options={[['', 'As recorded'] as const, ...PLACES]} />
        </Field>
        <Field label="What happened" wide>
          <Textarea label="What happened" value={v.reason} onChange={(e) => set('reason', e.target.value)} />
        </Field>
      </Fields>
      <Note top={8}>Within the last 14 days. Choose Office or Home and leave the times empty to change only where you worked. Approving it records your account of the day beside the punches.</Note>
    </Shell>
  )
}

export function OvertimeClaimForm({ cancelLabel, onDone, onCancel }: { cancelLabel?: string; onDone: (m: string) => void; onCancel: () => void }) {
  const writes = useAttendanceWrites()
  const [v, setV] = useState({ day: '', minutes: '60', reason: '' })
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    const problem = overtimeProblem(v, istToday())
    if (problem) return setFault(problem)
    const out = await writes.claimOvertime({ work_on: v.day, minutes: Number(v.minutes), reason: v.reason.trim() })
    if (out.error) return setFault(out.error)
    onDone('Overtime sent for approval')
  }
  return (
    <Shell fault={fault} cancelLabel={cancelLabel} onCancel={onCancel} onSend={() => void send()} send="Send">
      <Fields>
        <Field label="Which day">
          <DatePicker label="Which day" zone={TZ2} value={v.day ? parseIso(v.day) : null} onChange={(d) => setV((p) => ({ ...p, day: asDay(d) }))} />
        </Field>
        <Field label="Extra minutes">
          <Input label="Extra minutes" value={v.minutes} onChange={(e) => setV((p) => ({ ...p, minutes: e.target.value }))} mono inputMode="numeric" />
        </Field>
        <Field label="What was it for" wide>
          <Textarea label="What was it for" value={v.reason} onChange={(e) => setV((p) => ({ ...p, reason: e.target.value }))} />
        </Field>
      </Fields>
    </Shell>
  )
}

export function SwapAskForm({ peers, cancelLabel, onDone, onCancel }: { peers: { id: string; name: string }[]; cancelLabel?: string; onDone: (m: string) => void; onCancel: () => void }) {
  const writes = useAttendanceWrites()
  const [v, setV] = useState({ cover: peers[0]?.id ?? '', day: '', reason: '' })
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    const problem = swapProblem(v, istToday())
    if (problem) return setFault(problem)
    const out = await writes.askSwap({ cover_staff_member_id: v.cover, work_on: v.day, reason: v.reason.trim() })
    if (out.error) return setFault(out.error)
    onDone('Sent to your cover, then to your manager')
  }
  return (
    <Shell fault={fault} cancelLabel={cancelLabel} onCancel={onCancel} onSend={() => void send()} send="Send">
      <Fields>
        <Field label="Which day">
          <DatePicker label="Which day" zone={TZ2} value={v.day ? parseIso(v.day) : null} onChange={(d) => setV((p) => ({ ...p, day: asDay(d) }))} />
        </Field>
        <Field label="Who covers">
          <Combobox label="Who covers" value={v.cover} onChange={(c) => setV((p) => ({ ...p, cover: c }))} options={peers.map((p) => [p.id, p.name] as const)} />
        </Field>
        <Field label="Why" wide>
          <Input label="Why" value={v.reason} onChange={(e) => setV((p) => ({ ...p, reason: e.target.value }))} />
        </Field>
      </Fields>
      <Note top={8}>Your cover has to agree first. Then your department lead or an admin decides.</Note>
    </Shell>
  )
}
