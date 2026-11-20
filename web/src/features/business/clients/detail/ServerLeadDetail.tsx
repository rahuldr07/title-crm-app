import { Fault } from '@/shared/ui/Fault'
import { useRef, useState } from 'react'
import { useParams } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Checkbox, Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Inline } from '@/shared/ui/Layout'
import { ReachLink, telOf } from '@/shared/editors/ReachLink'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { useClients } from '@/domain/company/clients'
import { useUi } from '@/shared/ui/UiProvider'
import { usd } from '@/domain/clients/clients.map'
import { AppError } from '@/shared/lib/errors'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { leadRefusal, useLeadBook } from '@/domain/leads/leadBook'
import { useLeadDetail, useLeadWrites, useLeadWritesPending } from '@/domain/leads/useLeadsServer'
import { OPEN_STATUSES, STATUS_LABEL, codeFor, codeProblem, contactBody, contactName, contactProblem, idleText, ownerName, valueProblem } from '@/domain/leads/leads.map'
import type { ActivityKind, LeadStatus, WireContact, WireLeadDetail } from '@/domain/leads/leads.api'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useConfirm } from '@/shared/ui/Confirm'
import { loseSpec } from '@/features/business/clients/lostReason'
import { ProspectBody } from './ProspectBody'
import { serverFeed } from './leadDetail'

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

export function WinModal({ lead, onClose }: { lead: Pick<WireLeadDetail, 'id' | 'company_name'>; onClose: (message: string | null, client?: string) => void }) {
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
    onClose(`${lead.company_name} is now the client ${code.trim()}`, name.trim())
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

function Contacts({ lead, refused, edit }: { lead: WireLeadDetail; refused: string | null; edit: (c: WireContact | undefined) => void }) {
  return (
    <Card>
      <CardHead title="Contacts" actions={<Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={() => edit(undefined)}>Add</Btn>} />
      <CardBody>
        {lead.contacts.map((c, i) => (
          <div key={c.id} className={i ? 'border-t border-border py-3' : 'pb-3'}>
            <Inline gap={8}>
              <b className="text-sm">{contactName(c)}</b>
              {c.is_main ? <Chip kind="b">Main</Chip> : null}
              <Btn variant="outline" size="sm" className="ml-auto" {...blockedBy(refused)} onClick={() => edit(c)}>
                Edit
              </Btn>
            </Inline>
            {c.role ? <div className="text-13 text-ink2 mt-1">{c.role}</div> : null}
            <div className="mt-1 grid justify-items-start">
              {c.email ? <ReachLink href={`mailto:${c.email}`} icon="mail">{c.email}</ReachLink> : null}
              {c.phone ? <ReachLink href={telOf(c.phone)} icon="phone" mono>{c.phone}</ReachLink> : null}
            </div>
          </div>
        ))}
        {lead.contacts.length ? null : <p className="tf-muted">Nobody to contact yet.</p>}
      </CardBody>
    </Card>
  )
}

export function ServerLeadDetail() {
  const { leadId } = useParams({ from: '/clients/prospects/$leadId' })
  const go = useGo()
  const book = useLeadBook()
  const { account } = useSession()
  const staff = useStaff()
  const clients = useClients()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const winning = useRef(false)
  const q = useLeadDetail(leadId)
  const writes = useLeadWrites()
  const lead = q.data
  const refused = leadRefusal(book, 'Changing this prospect')
  const winRefused = leadRefusal(book, 'Making a client', 'clients')
  const me = account ? { id: account.account_id, name: account.name } : null

  if (q.error instanceof AppError && q.error.status === 404) return <NotFoundRecord what="prospect" backTo="/clients" backLabel="Clients" search={{ view: 'prospects' }} />
  if (q.isError) return <Banner tone="danger" title="The prospect could not be read from the server">Reload to try again.</Banner>
  if (!lead) return <p className="text-foreground">Loading the prospect.</p>

  const owner = ownerName(lead.owner_id, staff, me)
  const client = clients.find((c) => c.id === lead.client_id)
  const state = lead.status === 'won' ? 'client' : lead.status === 'lost' ? 'lost' : 'open'
  const worth = book.caps.priced && lead.expected_value ? usd(lead.expected_value) : null
  const warn = book.settings?.stale_warn_days ?? null
  const name = lead.company_name
  const done = (m: string | null) => {
    closeModal()
    if (m) toast({ title: m, rec: name })
  }
  const said = async (work: Promise<{ error: string | null }>, title: string) => {
    const out = await work
    if (!out.error) toast({ title, rec: name })
    return out.error
  }

  return (
    <ProspectBody
      facts={{
        name,
        sub: [state === 'client' ? 'Client' : state === 'lost' ? 'Lost' : `Prospect · ${STATUS_LABEL[lead.status][0]}`, lead.location_note, `${owner} looks after it`, ...(worth ? [`worth about ${worth} a year`] : [])].filter(Boolean).join(' · '),
        stage: lead.status,
        stages: OPEN_STATUSES.map((s) => [s, STATUS_LABEL[s][0]] as const),
        state,
        lost: lead.lost_reason,
        client: client ? () => go({ to: '/clients/$clientCode', params: { clientCode: client.n } }) : null,
        last: `${idleText(lead.days_idle)}${state === 'open' && lead.staleness !== 'ok' ? ' · gone quiet' : warn ? ` · counts as gone quiet after ${warn} days` : ''}${lead.next_follow_up_on ? ` · follow up on ${lead.next_follow_up_on}` : ''}`,
        deal: worth,
        flagged: lead.flagged,
        clockDays: warn,
        quiet: state === 'open' && lead.staleness !== 'ok' ? lead.days_idle : null,
        kinds: KINDS.map((k) => [k, `${k[0]?.toUpperCase()}${k.slice(1)}`] as const),
        feed: serverFeed(lead.activities, (id) => ownerName(id, staff, me)),
        refused,
        winRefused,
        more: [{ label: 'Edit details', refused: state === 'open' ? refused : `${name} is closed, so its details stay as they are.`, onSelect: () => openModal({ title: `Edit ${name}`, body: <EditModal lead={lead} onClose={done} /> }) }],
        contacts: <Contacts lead={lead} refused={refused} edit={(c) => openModal({ title: c ? 'Edit contact' : `Add a contact at ${name}`, body: <ContactModal lead={lead.id} existing={c} onClose={done} /> })} />,
      }}
      writes={{
        note: (kind, text) => said(writes.note(lead.id, kind as ActivityKind, text), 'Added to activity'),
        stage: (to) => said(writes.change(lead.id, { status: to as (typeof OPEN_STATUSES)[number] }), `Stage saved: ${STATUS_LABEL[to as LeadStatus][0]}`),
        flag: (on) => said(writes.change(lead.id, { flagged: on }), on ? 'Flagged for follow-up' : 'Flag cleared'),
        win: () => {
          if (winning.current) return
          winning.current = true
          openModal({
            title: `Make ${name} a client`,
            body: (
              <WinModal
                lead={lead}
                onClose={(m, client) => {
                  closeModal()
                  if (m && client) toast({ title: `${name} is a client now`, rec: client, link: { label: 'Open the client page', on: () => go({ to: '/clients/$clientCode', params: { clientCode: client } }) } })
                }}
              />
            ),
            onClose: () => {
              winning.current = false
            },
          })
        },
        lose: () => ask(loseSpec(name, async (why) => (await writes.lose(lead.id, why)).error, (why) => toast({ title: `${name} marked lost`, rec: name, text: why }))),
      }}
    />
  )
}
