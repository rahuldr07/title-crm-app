import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Chip } from '@/shared/ui/Chip'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useStaffBook } from '@/domain/people/staffBook'
import { hiringRefusal, useHiringBook } from '@/domain/recruitment/hiringBook'
import { useHiringWrites, useHiringWritesPending } from '@/domain/recruitment/useHiringServer'
import { actionFor, EMPLOYMENT_LABEL, nextStage, openingProblems, PIPELINE, STAGE_LABEL, unreadNames, years } from '@/domain/recruitment/hiring.map'
import { HiringBoard } from '@/features/hrms/recruitment/HiringBoard'
import { HANDLED } from '@/shared/lib/kanban'
import type { EmploymentCode, WireCandidate } from '@/domain/recruitment/hiring.api'
import { iso, parseIso, TZ2 } from '@/shared/lib/format'
import { DatePicker } from '@/shared/ui/DatePicker'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { wallNow } from '@/shared/lib/clock'
import { blockedBy } from '@/shared/lib/buttonProps'

function OpeningModal({ onDone }: { onDone: (m: ToastSpec) => void }) {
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
          Open the role
        </Btn>
      </FormActions>
    </form>
  )
}

function CandidateModal({ onDone }: { onDone: (m: ToastSpec) => void }) {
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

function JoinModal({ c, onDone }: { c: WireCandidate; onDone: (m: ToastSpec) => void }) {
  const writes = useHiringWrites()
  const busy = useHiringWritesPending()
  const [on, setOn] = useState(iso(wallNow()))
  const [email, setEmail] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    if (!on) return setFault('Pick the joining date.')
    const out = await writes.join(c.id, { joined_on: on, ...(email.trim() ? { work_email: email.trim() } : {}) })
    if (out.error) return setFault(out.error)
    onDone({ title: 'Marked joined', rec: c.full_name, text: 'Their staff record is created.' })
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

const moveRefusal = (c: WireCandidate, to: string): string | null => {
  if (c.staff_member_id) return `${c.full_name} has joined and is on the staff roster.`
  if (c.stage === 'rejected') return `${c.full_name} was rejected. Use Reopen to bring them back.`
  if (to === 'rejected') return null
  const next = nextStage(c.stage)
  return to === next ? null : `Candidates move one stage at a time — the next stage for ${c.full_name} is ${next ? STAGE_LABEL[next] : 'none'}.`
}

export function ServerHiring() {
  const book = useHiringBook()
  const writes = useHiringWrites()
  const busy = useHiringWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const done = (m: ToastSpec) => {
    closeModal()
    toast(m)
  }
  const manage = hiringRefusal(book, 'Changing hiring', 'manage', 'candidates')
  const joinRefusal = hiringRefusal(book, 'Marking someone joined', 'people')
  const [fault, refuse] = useRefusal()
  const run = (work: Promise<{ error: string | null }>, ok: ToastSpec) =>
    void work.then((o) => {
      if (refuse(o.error)) toast(ok)
    })

  const act = (c: WireCandidate) => {
    const a = actionFor(c)
    if (a === 'join') {
      if (!refuse(joinRefusal)) return
      return openModal({ title: `Mark ${c.full_name} joined`, body: <JoinModal c={c} onDone={done} /> })
    }
    if (a === 'advance') return run(writes.advance(c.id), { title: 'Moved on', rec: c.full_name })
    if (a === 'reopen') return run(writes.reopen(c.id), { title: 'Reopened', rec: c.full_name })
  }

  const reject = (c: WireCandidate) =>
    ask({
      intent: 'loss',
      title: `Reject ${c.full_name}?`,
      body: 'The candidate leaves the pipeline. The reason is kept on their record.',
      reason: { label: 'Why they are rejected', placeholder: 'For example: no right to work' },
      confirm: 'Reject the candidate',
      cancel: 'Keep them',
      onConfirm: async (why) => {
        const out = await writes.reject(c.id, why ?? '')
        if (out.error) throw new Refusal(out.error)
        refuse(null)
        toast({ title: 'Candidate rejected', rec: c.full_name })
      },
    })

  const close = (o: { id: string; title: string }) =>
    ask({
      intent: 'loss',
      title: `Close ${o.title}?`,
      body: 'Nobody new can be added to it and candidates cannot move on. Candidates already on it stay on record.',
      confirm: 'Close the opening',
      cancel: 'Keep it open',
      onConfirm: async () => {
        const out = await writes.close(o.id)
        if (out.error) throw new Refusal(out.error)
        refuse(null)
        toast({ title: 'Opening closed', rec: o.title })
      },
    })

  const actionLabel = (c: WireCandidate): string | null => {
    const a = actionFor(c)
    return a === 'join' ? 'Mark joined' : a === 'advance' ? 'Move on' : a === 'reopen' ? 'Reopen' : null
  }

  return (
    <>
      <PageHead
        band
        title="Recruitment"
        sub={`${book.openings.filter((o) => o.status === 'open').length} open roles · ${book.candidates.length} candidates`}
        actions={
          <>
            <Btn variant="outline" {...blockedBy(manage)} onClick={() => openModal({ title: 'Add a candidate', body: <CandidateModal onDone={done} /> })}>
              Add candidate
            </Btn>
            <Btn {...blockedBy(manage)} onClick={() => openModal({ title: 'Open a role', body: <OpeningModal onDone={done} /> })}>
              Open a role
            </Btn>
          </>
        }
      />
      <Fault text={fault} />
      {book.unread.length ? (
        <Banner tone="danger" title="Part of recruitment could not be read from the server">
          Could not read: {unreadNames(book.unread)}. Reload to try again.
        </Banner>
      ) : null}
      <HiringBoard
        fill={false}
        label="Candidates by stage"
        columns={[...PIPELINE, 'rejected' as const].map((stage) => ({ key: stage, label: STAGE_LABEL[stage], empty: 'Nobody here.' }))}
        items={book.candidates}
        idOf={(c) => c.id}
        columnOf={(c) => c.stage}
        nameOf={(c) => c.full_name}
        canMove={(c, to) => manage ?? moveRefusal(c, to)}
        onMove={async (c, to) => {
          if (to === 'rejected') {
            reject(c)
            return HANDLED
          }
          if (to === 'joined') {
            if (joinRefusal) return joinRefusal
            act(c)
            return HANDLED
          }
          return (await writes.advance(c.id)).error
        }}
        renderCard={(c) => {
          const label = actionLabel(c)
          return (
            <>
              <b className="text-13">{c.full_name}</b>
              <span className="text-13">
                {c.opening_title} · {years(c.experience_years)} yrs · {c.source}
              </span>
              {c.note ? <span className="text-13">{c.note}</span> : null}
              {c.rejected_reason ? <span className="text-13">{c.rejected_reason}</span> : null}
              {c.staff_member_id ? (
                <span>
                  <Chip kind="v">On the roster</Chip>
                </span>
              ) : null}
              <span className="flex flex-wrap gap-2">
                {label ? (
                  <Btn size="sm" {...blockedBy(manage)} busy={busy} onClick={() => act(c)}>
                    {label}
                  </Btn>
                ) : null}
                {c.stage !== 'rejected' && c.stage !== 'joined' ? (
                  <Btn size="sm" variant="outline" {...blockedBy(manage)} busy={busy} onClick={() => reject(c)}>
                    Reject
                  </Btn>
                ) : null}
              </span>
            </>
          )
        }}
      />
      <Card top={14}>
        <CardHead title="Openings" />
        {book.openings.length ? (
          <List bare>
            {book.openings.map((o) => (
              <ListItem
                key={o.id}
                title={o.title}
                detail={`${EMPLOYMENT_LABEL[o.employment_type]} · ${o.filled} of ${o.seats} filled · ${o.reason}`}
                right={
                  o.status === 'open' ? (
                    <Btn size="sm" variant="outline" {...blockedBy(manage)} busy={busy} onClick={() => close(o)}>
                      Close
                    </Btn>
                  ) : (
                    <Chip kind="n">Closed</Chip>
                  )
                }
              />
            ))}
          </List>
        ) : (
          <CardBody>
            <Note>No role is open. Open a role to start a pipeline.</Note>
          </CardBody>
        )}
      </Card>
    </>
  )
}
