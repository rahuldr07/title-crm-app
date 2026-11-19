import { Fault } from '@/shared/ui/Fault'
import { useState } from 'react'
import { useParams } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Zone } from '@/shared/ui/Zone'
import { KeyValues, Timeline } from '@/shared/ui/DetailList'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Checkbox, Input, Select, Textarea } from '@/shared/ui/Controls'
import { Inline } from '@/shared/ui/Layout'
import { ReachLink, telOf } from '@/shared/editors/ReachLink'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { useClients } from '@/domain/company/clients'
import { useUi } from '@/shared/ui/UiProvider'
import { usd } from '@/domain/clients/clients.map'
import { fmtDT, TZ } from '@/shared/lib/format'
import { AppError } from '@/shared/lib/errors'
import { etWall } from '@/domain/orders/orders.map'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { leadRefusal, useLeadBook } from '@/domain/leads/leadBook'
import { useLeadDetail, useLeadWrites, useLeadWritesPending } from '@/domain/leads/useLeadsServer'
import { STATUS_LABEL, codeFor, codeProblem, contactBody, contactName, contactProblem, idleText, isClosed, ownerName, valueProblem } from '@/domain/leads/leads.map'
import type { ActivityKind, WireContact, WireLeadDetail } from '@/domain/leads/leads.api'
import { blockedBy } from '@/shared/lib/buttonProps'

const KINDS: ActivityKind[] = ['note', 'call', 'email', 'meeting']

const ZONES = [
  ['America/New_York', 'Eastern'],
  ['America/Chicago', 'Central'],
  ['America/Denver', 'Mountain'],
  ['America/Phoenix', 'Arizona'],
  ['America/Los_Angeles', 'Pacific'],
  ['America/Anchorage', 'Alaska'],
  ['Pacific/Honolulu', 'Hawaii'],
] as const

function ContactModal({ lead, existing, onClose }: { lead: string; existing: WireContact | undefined; onClose: (message: string | null) => void }) {
  const writes = useLeadWrites()
  const busy = useLeadWritesPending()
  const [v, setV] = useState({ name: existing?.full_name ?? '', role: existing?.role ?? '', email: existing?.email ?? '', phone: existing?.phone ?? '', main: existing?.is_main ?? false })
  const [fault, setFault] = useState<string | null>(null)
  const submit = async () => {
    const problem = contactProblem(v)
    if (problem) return setFault(problem)
    const body = contactBody(v)
    const out = existing ? await writes.changeContact(lead, existing.id, body) : await writes.addContact(lead, body)
    if (out.error) return setFault(out.error)
    onClose(existing ? 'Contact saved' : 'Contact added')
  }
  const remove = async () => {
    if (!existing) return
    const out = await writes.removeContact(lead, existing.id)
    if (out.error) return setFault(out.error)
    onClose('Contact removed')
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Name"><Input label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Role"><Input label="Role" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} /></Field>
        <Field label="Email"><Input label="Email" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label="Phone"><Input label="Phone" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
      </Fields>
      <Field layout="wrap" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }} label=" Main contact">
        <Checkbox field checked={v.main} onChange={(e) => setV({ ...v, main: e.target.checked })} />
      </Field>
      <FormActions>
        <Btn variant="outline" onClick={() => onClose(null)}>Cancel</Btn>
        {existing ? <Btn variant="destructive" busy={busy} onClick={() => void remove()}>Remove</Btn> : null}
        <Btn submit busy={busy}>Save contact</Btn>
      </FormActions>
    </form>
  )
}

export function WinModal({ lead, onClose }: { lead: Pick<WireLeadDetail, 'id' | 'company_name'>; onClose: (message: string | null) => void }) {
  const writes = useLeadWrites()
  const busy = useLeadWritesPending()
  const [code, setCode] = useState(codeFor(lead.company_name))
  const [name, setName] = useState(lead.company_name)
  const [zone, setZone] = useState<string>('America/New_York')
  const [fault, setFault] = useState<string | null>(null)
  const submit = async () => {
    const problem = codeProblem(code)
    if (problem) return setFault(problem)
    if (!name.trim()) return setFault('A client needs a name.')
    const out = await writes.win(lead.id, { client_code: code.trim(), client_name: name.trim(), timezone: zone })
    if (out.error) return setFault(out.error)
    onClose(`${lead.company_name} is now the client ${code.trim()}`)
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Fault text={fault} />
      <p className="m-0 mb-3 text-sm">Winning {lead.company_name} creates the client below. The lead is closed and keeps its history.</p>
      <Fields>
        <Field label="Client code" hint="2 to 8 capital letters or digits, what staff type.">
          <Input label="Client code" mono value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </Field>
        <Field label="Client name"><Input label="Client name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Time zone" wide hint="Deadlines and invoice dates follow it.">
          <Select label="Time zone" value={zone} onChange={setZone} options={ZONES.map(([k, l]) => [k, l] as const)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={() => onClose(null)}>Cancel</Btn>
        <Btn submit busy={busy}>Win and create the client</Btn>
      </FormActions>
    </form>
  )
}

export function LoseModal({ lead, onClose }: { lead: Pick<WireLeadDetail, 'id' | 'company_name'>; onClose: (message: string | null) => void }) {
  const writes = useLeadWrites()
  const busy = useLeadWritesPending()
  const [why, setWhy] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const submit = async () => {
    if (!why.trim()) return setFault('A reason is required, so the next person knows why.')
    const out = await writes.lose(lead.id, why.trim())
    if (out.error) return setFault(out.error)
    onClose(`${lead.company_name} marked lost`)
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Why was it lost?" wide><Textarea field label="Why was it lost?" value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={() => onClose(null)}>Cancel</Btn>
        <Btn variant="destructive" submit busy={busy}>Mark lost</Btn>
      </FormActions>
    </form>
  )
}

function EditModal({ lead, onClose }: { lead: WireLeadDetail; onClose: (message: string | null) => void }) {
  const writes = useLeadWrites()
  const busy = useLeadWritesPending()
  const book = useLeadBook()
  const [v, setV] = useState({ name: lead.company_name, loc: lead.location_note ?? '', value: lead.expected_value ?? '', follow: lead.next_follow_up_on ?? '', status: lead.status })
  const [fault, setFault] = useState<string | null>(null)
  const submit = async () => {
    if (!v.name.trim()) return setFault('A company name is required.')
    const bad = valueProblem(v.value)
    if (bad) return setFault(bad)
    const out = await writes.change(lead.id, {
      company_name: v.name.trim(),
      location_note: v.loc.trim() || null,
      next_follow_up_on: v.follow.trim() || null,
      ...(book.caps.priced ? { expected_value: v.value.trim() ? (v.value.includes('.') ? v.value.trim() : `${v.value.trim()}.00`) : null } : {}),
      ...(v.status !== 'won' && v.status !== 'lost' ? { status: v.status } : {}),
    })
    if (out.error) return setFault(out.error)
    onClose(`${v.name.trim()} saved`)
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Company" wide><Input label="Company" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Location"><Input label="Location" value={v.loc} onChange={(e) => setV({ ...v, loc: e.target.value })} /></Field>
        <Field label="Follow up on" hint="YYYY-MM-DD, empty to clear."><Input label="Follow up on" mono value={v.follow} onChange={(e) => setV({ ...v, follow: e.target.value })} /></Field>
        {book.caps.priced ? <Field label="Deal value (USD)"><Input label="Deal value" mono value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} /></Field> : null}
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={() => onClose(null)}>Cancel</Btn>
        <Btn submit busy={busy}>Save changes</Btn>
      </FormActions>
    </form>
  )
}

export function ServerLeadDetail() {
  const { leadId } = useParams({ from: '/clients/prospects/$leadId' })
  const navigate = useGo()
  const book = useLeadBook()
  const { account } = useSession()
  const staff = useStaff()
  const clients = useClients()
  const { openModal, closeModal, toast } = useUi()
  const q = useLeadDetail(leadId)
  const writes = useLeadWrites()
  const busy = useLeadWritesPending()
  const [kind, setKind] = useState<ActivityKind>('note')
  const [text, setText] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const lead = q.data
  const refused = leadRefusal(book, 'Changing this lead')
  const winRefused = leadRefusal(book, 'Winning a lead', 'clients')
  const me = account ? { id: account.account_id, name: account.name } : null

  if (q.error instanceof AppError && q.error.status === 404) return <NotFoundRecord what="lead" backTo="/clients" backLabel="Prospects" search={{ part: 'prospects' }} />
  if (q.isError) return <Banner tone="danger" title="The lead could not be read from the server">Reload to try again.</Banner>
  if (!lead) return <p className="text-foreground">Loading the lead.</p>

  const [label, tone] = STATUS_LABEL[lead.status]
  const closed = isClosed(lead.status)
  const client = clients.find((c) => c.id === lead.client_id)
  const done = (m: string | null) => {
    closeModal()
    if (m) toast({ title: m, rec: lead.company_name })
  }
  const modal = (title: string, body: React.ReactNode) => openModal({ title, body })

  const addNote = async () => {
    if (!text.trim()) return setFault('A note needs something in it.')
    setFault(null)
    const out = await writes.note(lead.id, kind, text.trim())
    if (out.error) return setFault(out.error)
    setText('')
    toast({ title: 'Note added', rec: lead.company_name, text: 'The quiet clock resets.' })
  }
  const toggleFlag = async () => {
    const out = await writes.change(lead.id, { flagged: !lead.flagged })
    if (out.error) return setFault(out.error)
    setFault(null)
    toast({ title: lead.flagged ? 'Flag cleared' : 'Flagged for follow-up', rec: lead.company_name })
  }

  return (
    <>
      <PageHead
        parent={{ to: '/clients', search: { part: 'prospects' }, label: 'Leads' }}
        title={lead.company_name}
        sub={`${lead.location_note ?? 'no location'} · ${lead.contacts.length} contact${lead.contacts.length === 1 ? '' : 's'} · owned by ${ownerName(lead.owner_id, staff, me)}`}
        actions={
          <>
            <Chip kind={tone}>{label}</Chip>
            {!closed ? (
              <>
                <Btn variant={lead.flagged ? 'primary' : 'outline'} {...blockedBy(refused)} busy={busy} onClick={() => void toggleFlag()}>
                  {lead.flagged ? '✓ Flagged for follow-up' : 'Flag for follow-up'}
                </Btn>
                <Btn variant="outline" {...blockedBy(refused)} onClick={() => modal(`Mark ${lead.company_name} lost`, <LoseModal lead={lead} onClose={done} />)}>
                  Lost
                </Btn>
                <Btn {...blockedBy(winRefused)} onClick={() => modal(`Win ${lead.company_name}`, <WinModal lead={lead} onClose={done} />)}>
                  Won
                </Btn>
              </>
            ) : null}
          </>
        }
      />

      <Fault text={fault} />

      {lead.status === 'won' ? (
        <Banner tone="success" title="Won: this lead is now a client">
          {client ? (
            <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/clients/$clientCode', params: { clientCode: client.n } })}>
              Open {client.n}
            </Btn>
          ) : (
            'The client was created.'
          )}
        </Banner>
      ) : lead.status === 'lost' ? (
        <Banner tone="danger" title="Lost">
          {lead.lost_reason ?? 'No reason recorded.'}
        </Banner>
      ) : lead.needs_follow_up ? (
        <Banner tone="warning" title={lead.flagged ? 'Flagged for follow-up' : `No contact for ${idleText(lead.days_idle)}`}>
          {lead.next_follow_up_on ? `Follow-up date ${lead.next_follow_up_on}. ` : ''}Add a note once you have been in touch.
        </Banner>
      ) : null}

      <div className="grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_320px] min-[1081px]:grid-rows-[auto_1fr]">
        <div className="min-w-0 min-[1081px]:col-start-1 min-[1081px]:row-span-2 min-[1081px]:row-start-1">
          <Card>
            <CardHead
              title="Activity"
              actions={
                <span className="text-13 text-foreground">
                  {lead.activities.length} · last {idleText(lead.days_idle)}
                </span>
              }
            />
            <CardBody>
              <Inline wrap gap={9} className="mb-2">
                <Select label="Kind" style={{ minWidth: 120 }} value={kind} onChange={setKind} options={KINDS.map((k) => [k, k[0]?.toUpperCase() + k.slice(1)] as const)} />
              </Inline>
              <Textarea label="Add to the activity" placeholder="What happened: what they said, what you quoted, what you agreed" value={text} onChange={(e) => setText(e.target.value)} />
              <Inline wrap gap={9} className="mt-2.5">
                <Btn size="sm" {...blockedBy(refused, !text.trim() && 'Write a note first.')} busy={busy} onClick={() => void addNote()}>
                  Add
                </Btn>
                <span className="text-13 text-foreground ml-auto">Adding resets the quiet clock</span>
              </Inline>
            </CardBody>
            <CardBody>
              <Timeline
                entries={lead.activities.map((a) => ({
                  id: a.id,
                  when: (
                    <>
                      {fmtDT(etWall(a.occurred_at))} <Zone z={TZ} />
                    </>
                  ),
                  who: `${a.kind} · ${a.created_by_id ? ownerName(a.created_by_id, staff, me) : 'system'}`,
                  what: ` ${a.summary}`,
                }))}
              />
            </CardBody>
          </Card>
        </div>
        <div className="min-[1081px]:col-start-2 min-[1081px]:row-start-1">
          <Card>
            <CardHead title="Contacts" />
            <CardBody>
            {lead.contacts.map((c, i) => (
              <div key={c.id} className={i ? 'border-t border-border py-3' : 'pb-3'}>
                <Inline gap={8}>
                  <b className="text-sm">{contactName(c)}</b>
                  {c.is_main ? <Chip kind="b">Main</Chip> : null}
                  <Btn variant="outline" size="sm" className="ml-auto py-1 px-2" {...blockedBy(refused)} onClick={() => modal('Edit contact', <ContactModal lead={lead.id} existing={c} onClose={done} />)}>
                    Edit
                  </Btn>
                </Inline>
                {c.role ? <div className="text-13 text-foreground mt-1">{c.role}</div> : null}
                <div className="mt-1 grid justify-items-start">
                  {c.email ? <ReachLink href={`mailto:${c.email}`} icon="mail">{c.email}</ReachLink> : null}
                  {c.phone ? <ReachLink href={telOf(c.phone)} icon="phone" mono>{c.phone}</ReachLink> : null}
                </div>
              </div>
            ))}
            <Btn variant="outline" size="sm" className="w-full mt-3" {...blockedBy(refused)} onClick={() => modal(`Add a contact at ${lead.company_name}`, <ContactModal lead={lead.id} existing={undefined} onClose={done} />)}>
              ＋ Add a contact
            </Btn>
            </CardBody>
          </Card>
        </div>
        <aside className="min-[1081px]:col-start-2 min-[1081px]:row-start-2">
          <Card padded>
            <h2 className="mb-2.5 text-base font-semibold">Details</h2>
            <KeyValues
              rows={[
                ['Status', <Chip kind={tone}>{label}</Chip>],
                ['Owner', ownerName(lead.owner_id, staff, me)],
                ['Location', lead.location_note ?? '—'],
                ...(book.caps.priced ? [['Deal value', lead.expected_value ? <span className="font-mono tabular-nums">{usd(lead.expected_value)}</span> : '—'] as [React.ReactNode, React.ReactNode]] : []),
                ['Follow up on', lead.next_follow_up_on ?? '—'],
                ['Notes', lead.notes ?? '—'],
              ]}
            />
            {!closed ? (
              <Btn variant="outline" size="sm" className="w-full mt-3" {...blockedBy(refused)} onClick={() => modal(`Edit ${lead.company_name}`, <EditModal lead={lead} onClose={done} />)}>
                Edit details
              </Btn>
            ) : null}
          </Card>
        </aside>
      </div>
    </>
  )
}
