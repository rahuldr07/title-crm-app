import { Refusal } from '@/shared/lib/refusal'
import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Chip } from '@/shared/ui/Chip'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { Row, Rows } from '@/shared/ui/DetailList'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useStaffBook } from '@/domain/people/staffBook'
import { hiringRefusal, useHiringBook } from '@/domain/recruitment/hiringBook'
import { useHiringWrites, useHiringWritesPending } from '@/domain/recruitment/useHiringServer'
import { actionFor, EMPLOYMENT_LABEL, openingProblems, PIPELINE, STAGE_LABEL, years } from '@/domain/recruitment/hiring.map'
import type { EmploymentCode, WireCandidate } from '@/domain/recruitment/hiring.api'
import { iso } from '@/shared/lib/format'
import { wallNow } from '@/shared/lib/clock'
import { blockedBy } from '@/shared/lib/buttonProps'

function Fault({ text }: { text: string | null }) {
  return text ? (
    <div role="alert">
      <Banner kind="d" icon="⚑" margin="0 0 12px">
        {text}
      </Banner>
    </div>
  ) : null
}

function OpeningModal({ onDone }: { onDone: (m: string) => void }) {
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
    onDone('Role opened')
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

function CandidateModal({ onDone }: { onDone: (m: string) => void }) {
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
    onDone('Candidate added')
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

function JoinModal({ c, onDone }: { c: WireCandidate; onDone: (m: string) => void }) {
  const writes = useHiringWrites()
  const busy = useHiringWritesPending()
  const [on, setOn] = useState(iso(wallNow()))
  const [email, setEmail] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    if (!on) return setFault('Pick the joining date.')
    const out = await writes.join(c.id, { joined_on: on, ...(email.trim() ? { work_email: email.trim() } : {}) })
    if (out.error) return setFault(out.error)
    onDone(`${c.full_name} joined`)
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void send() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Joining date">
          <Input label="Joining date" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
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

export function ServerHiring() {
  const book = useHiringBook()
  const writes = useHiringWrites()
  const busy = useHiringWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const done = (m: string) => {
    closeModal()
    toast(m)
  }
  const manage = hiringRefusal(book, 'Changing hiring', 'manage', 'candidates')
  const joinRefusal = hiringRefusal(book, 'Marking someone joined', 'people')
  const run = (work: Promise<{ error: string | null }>, ok: string) => void work.then((o) => toast(o.error ?? ok))

  const act = (c: WireCandidate) => {
    const a = actionFor(c)
    if (a === 'join') {
      if (joinRefusal) return toast(joinRefusal)
      return openModal({ title: `Mark ${c.full_name} joined`, body: <JoinModal c={c} onDone={done} /> })
    }
    if (a === 'advance') return run(writes.advance(c.id), 'Moved on')
    if (a === 'reopen') return run(writes.reopen(c.id), 'Reopened')
  }

  const actionLabel = (c: WireCandidate): string | null => {
    const a = actionFor(c)
    return a === 'join' ? 'Mark joined' : a === 'advance' ? 'Move on' : a === 'reopen' ? 'Reopen' : null
  }

  return (
    <>
      <PageHead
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
      {book.unread.length ? (
        <Banner kind="d" icon="⚑" title="Part of recruitment could not be read from the server">
          {book.unread.join(', ')}. Reload to try again.
        </Banner>
      ) : null}
      {[...PIPELINE, 'rejected' as const].map((stage) => {
        const list = book.candidates.filter((c) => c.stage === stage)
        return (
          <Card key={stage} top={14}>
            <CardHead title={`${STAGE_LABEL[stage]} (${list.length})`} />
            {list.length ? (
              <Rows bare>
                {list.map((c) => {
                  const label = actionLabel(c)
                  return (
                    <Row
                      key={c.id}
                      title={c.full_name}
                      detail={`${c.opening_title} · ${years(c.experience_years)} yrs · ${c.source}${c.note ? ` · ${c.note}` : ''}${c.rejected_reason ? ` · ${c.rejected_reason}` : ''}`}
                      right={
                        <span className="flex gap-2">
                          {label ? (
                            <Btn size="sm" {...blockedBy(manage)} busy={busy} onClick={() => act(c)}>
                              {label}
                            </Btn>
                          ) : null}
                          {c.stage !== 'rejected' && c.stage !== 'joined' ? (
                            <Btn size="sm" variant="outline" {...blockedBy(manage)} busy={busy} onClick={() =>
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
                                  toast('Candidate rejected')
                                },
                              })
                            }>
                              Reject
                            </Btn>
                          ) : null}
                          {c.staff_member_id ? <Chip kind="v">On the roster</Chip> : null}
                        </span>
                      }
                    />
                  )
                })}
              </Rows>
            ) : (
              <Note>Nobody here.</Note>
            )}
          </Card>
        )
      })}
      <Card top={14}>
        <CardHead title="Openings" />
        {book.openings.length ? (
          <Rows bare>
            {book.openings.map((o) => (
              <Row
                key={o.id}
                title={o.title}
                detail={`${EMPLOYMENT_LABEL[o.employment_type]} · ${o.filled} of ${o.seats} filled · ${o.reason}`}
                right={
                  o.status === 'open' ? (
                    <Btn size="sm" variant="outline" {...blockedBy(manage)} busy={busy} onClick={() => run(writes.close(o.id), 'Opening closed')}>
                      Close
                    </Btn>
                  ) : (
                    <Chip kind="n">Closed</Chip>
                  )
                }
              />
            ))}
          </Rows>
        ) : (
          <Note>No role is open. Open a role to start a pipeline.</Note>
        )}
      </Card>
    </>
  )
}
