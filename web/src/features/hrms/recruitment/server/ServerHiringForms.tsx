import { useState } from 'react'
import { Fault } from '@/shared/ui/Fault'
import { Btn } from '@/shared/ui/Button'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { DatePicker } from '@/shared/ui/DatePicker'
import { useStaffBook } from '@/domain/people/staffBook'
import { useHiringBook } from '@/domain/recruitment/hiringBook'
import { useHiringWrites, useHiringWritesPending } from '@/domain/recruitment/useHiringServer'
import { EMPLOYMENT_LABEL, openingProblems } from '@/domain/recruitment/hiring.map'
import type { EmploymentCode, WireCandidate } from '@/domain/recruitment/hiring.api'
import { iso, parseIso, TZ2 } from '@/shared/lib/format'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { wallNow } from '@/shared/lib/clock'

export function OpeningModal({ onDone }: { onDone: (m: ToastSpec) => void }) {
  const writes = useHiringWrites()
  const busy = useHiringWritesPending()
  const depts = useStaffBook().wireDepartments
  const [title, setTitle] = useState('')
  const [dept, setDept] = useState(depts[0]?.id ?? '')
  const [seats, setSeats] = useState('1')
  const [type, setType] = useState<EmploymentCode>('full_time')
  const [reason, setReason] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    const found = openingProblems({ title, seats: Number(seats), reason })[0]
    if (found) return setFault(found.message)
    const out = await writes.opening({ title: title.trim(), ...(dept ? { department_id: dept } : {}), seats: Number(seats), employment_type: type, reason: reason.trim() })
    if (out.error) return setFault(out.error)
    onDone({ title: 'Role opened', rec: title.trim() })
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void send() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Title" wide>
          <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Department">
          <Select label="Department" value={dept} onChange={setDept} options={depts.map((d) => [d.id, d.name] as const)} />
        </Field>
        <Field label="Seats">
          <Input label="Seats" type="number" min={1} max={50} value={seats} onChange={(e) => setSeats(e.target.value)} />
        </Field>
        <Field label="Employment">
          <Select label="Employment" value={type} onChange={setType} options={(Object.keys(EMPLOYMENT_LABEL) as EmploymentCode[]).map((k) => [k, EMPLOYMENT_LABEL[k]] as const)} />
        </Field>
        <Field label="Why this opening exists" wide>
          <Textarea label="Why this opening exists" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn submit busy={busy}>
          Add the opening
        </Btn>
      </FormActions>
    </form>
  )
}

export function CandidateModal({ onDone }: { onDone: (m: ToastSpec) => void }) {
  const writes = useHiringWrites()
  const busy = useHiringWritesPending()
  const book = useHiringBook()
  const open = book.openings.filter((o) => o.status === 'open')
  const [openingId, setOpeningId] = useState(open[0]?.id ?? '')
  const [name, setName] = useState('')
  const [exp, setExp] = useState('0')
  const [source, setSource] = useState('')
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    if (!openingId) return setFault('Pick the opening this person applied to.')
    if (!name.trim()) return setFault('A name is needed.')
    const n = Number(exp)
    if (!Number.isFinite(n) || n < 0) return setFault('Experience is a number of years.')
    const out = await writes.candidate({ opening_id: openingId, full_name: name.trim(), experience_years: n.toFixed(1), source: source.trim(), note: note.trim() })
    if (out.error) return setFault(out.error)
    onDone({ title: 'Candidate added', rec: name.trim() })
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void send() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Opening">
          <Select label="Opening" value={openingId} onChange={setOpeningId} options={open.map((o) => [o.id, o.title] as const)} />
        </Field>
        <Field label="Name">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Years of experience">
          <Input label="Years of experience" type="number" min={0} value={exp} onChange={(e) => setExp(e.target.value)} />
        </Field>
        <Field label="Source">
          <Input label="Source" value={source} onChange={(e) => setSource(e.target.value)} />
        </Field>
        <Field label="Note" wide>
          <Textarea label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn submit busy={busy}>
          Add
        </Btn>
      </FormActions>
    </form>
  )
}

export function JoinModal({ c, onDone }: { c: WireCandidate; onDone: (m: ToastSpec, staffId?: string) => void }) {
  const writes = useHiringWrites()
  const busy = useHiringWritesPending()
  const [on, setOn] = useState(iso(wallNow()))
  const [email, setEmail] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    if (!on) return setFault('Pick the joining date.')
    const out = await writes.join(c.id, { joined_on: on, ...(email.trim() ? { work_email: email.trim() } : {}) })
    if (out.error) return setFault(out.error)
    onDone({ title: 'Marked joined', rec: c.full_name, text: 'Their staff record is created.' }, out.value?.staff.id)
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void send() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Joining date">
          <DatePicker label="Joining date" zone={TZ2} value={on ? parseIso(on) : null} onChange={(d) => setOn(d ? iso(d) : '')} />
        </Field>
        <Field label="Work email">
          <Input label="Work email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn submit busy={busy}>
          Mark joined
        </Btn>
      </FormActions>
    </form>
  )
}
