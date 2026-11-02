import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import type { ReactNode } from 'react'
import { useWatch } from 'react-hook-form'
import { useParams } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { KeyValues, Rows } from '@/shared/ui/DetailList'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { LSTATUS } from '@/data/budget'
import { whoName } from '@/domain/people/roster'
import { daysSince, fmtDate, initials, labelOf, money, TZ } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { convertLead, isStale, lastTouch, leadAge, leadById, updateLead, useLeads } from '@/domain/leads/leads'
import { useClientEditor } from '@/shared/editors/useClientEditor'
import type { Lead } from '@/data/types'
import { Field, Form, FormAlert, SaveState } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Checkbox, Select, Textarea } from '@/shared/ui/Controls'
import { Inline } from '@/shared/ui/Layout'
import { ServerLeadDetail } from '@/features/business/leads/ServerLeadDetail'
import { useLeadBook } from '@/domain/leads/leadBook'
import { ContactForm } from './ContactForm'
import { LeadBanner } from './LeadBanner'
import { LeadContacts } from './LeadContacts'
import { LeadForm } from './LeadForm'
import { clientDraft, firstContact as firstOf, newestFirst } from './leadDetail'
import { noteSchema } from './leadForms'

function LeadDetail() {
  const { leadId } = useParams({ from: '/leads/$leadId' })
  const navigate = useGo()
  const { me, can } = useSession()
  const { toast, openModal, closeModal } = useUi()
  const { editClient } = useClientEditor()

  const leads = useLeads()
  const note = useZodForm(noteSchema, { t: '' })
  const draft = useWatch({ control: note.control, name: 't' })
  const alert = useFormAlert()

  const [fault, refuse] = useRefusal()

  const edit = (fn: (l: Lead) => Lead): boolean => {
    return refuse(updateLead(me, leadId, fn))
  }

  const lead = leadById(leadId, leads)
  if (!lead) return <NotFoundRecord what="lead" backTo="/leads" backLabel="Leads" />

  const age = leadAge(lead)
  const stale = isStale(lead)
  const notes = newestFirst(lead.notes)
  const [label, kind] = labelOf(LSTATUS, lead.st)

  const setStatus = (v: Lead['st']) => {
    if (edit((l) => ({ ...l, st: v, flag: v === 'won' || v === 'lost' ? false : !!l.flag })))
      toast(`${lead.co} — ${labelOf(LSTATUS, v)[0]}`)
  }

  const toggleFlag = () => {
    const on = !lead.flag
    if (edit((l) => ({ ...l, flag: on }))) toast(on ? 'Flagged for follow-up' : 'Flag cleared')
  }

  const addNote = ({ t }: { t: string }) => {
    if (!t) return alert.fail('A note needs something in it')
    const refused = updateLead(me, leadId, (l) => ({ ...l, notes: [...l.notes, { w: me.id, at: now(), t }] }))
    if (refused) return alert.fail(refused)
    note.reset({ t: '' })
    toast('Note added — the quiet clock resets')
  }

  const toClient = () =>
    lead.client
      ? navigate({ to: '/clients/$clientCode', params: { clientCode: lead.client } })
      : editClient(undefined, clientDraft(lead), (next) => convertLead(me, leadId, next))

  const editContact = (index: number) => {
    const existing = index >= 0 ? lead.contacts[index] : undefined
    openModal({
      title: index >= 0 ? 'Edit contact' : `Add a contact at ${lead.co}`,
      body: (
        <ContactForm
          id="lc-form"
          initial={{ n: '', role: '', e: '', p: '', ...existing, main: !!existing?.main }}
          onSave={(held) => {
            const refused = updateLead(me, leadId, (l) => {
              const others = held.main ? l.contacts.map((c) => ({ ...c, main: false })) : l.contacts
              return {
                ...l,
                contacts: index >= 0 && others[index] ? others.map((c, i) => (i === index ? { ...c, ...held } : c)) : [...others, held],
              }
            })
            if (refused) return refused
            closeModal()
            toast(index >= 0 ? `${held.n || held.e} saved` : `${held.n || held.e} added`)
            return null
          }}
        />
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Cancel
          </Btn>
          <Btn submit form="lc-form">
            Save contact
          </Btn>
        </>
      ),
    })
  }

  const editLead = () =>
    openModal({
      title: `Edit ${lead.co}`,
      body: (
        <LeadForm
          id="ld-form"
          initial={{ co: lead.co, loc: lead.loc, st: lead.st, own: lead.own, deal: lead.deal ? String(lead.deal) : '' }}
          onSave={(held) => {
            const refused = updateLead(me, leadId, (l) => ({
              ...l,
              co: held.co,
              loc: held.loc || '—',
              st: held.st,
              own: held.own,
              deal: held.deal || undefined,
              flag: ['won', 'lost'].includes(held.st) ? false : !!l.flag,
            }))
            if (refused) return refused
            closeModal()
            toast(`${held.co} saved`)
            return null
          }}
        />
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Cancel
          </Btn>
          <Btn submit form="ld-form">
            Save changes
          </Btn>
        </>
      ),
    })

  const firstContact = firstOf(lead.notes)

  return (
    <>
      <PageHead
        parent={{ to: '/leads', label: 'Leads' }}
        title={lead.co}
        sub={`${lead.loc} · ${lead.contacts.length} contact${lead.contacts.length === 1 ? '' : 's'} · owned by ${whoName(lead.own)}`}
        actions={
          <>
            <Select
              label="Status"
              style={{ minWidth: 150 }}
              value={lead.st}
              onChange={setStatus}
              options={Object.entries(LSTATUS).map(([k, v]) => [k as Lead['st'], v[0]] as const)}
            />
            <Btn variant={lead.flag ? 'primary' : 'outline'} onClick={toggleFlag}>
              {lead.flag ? '✓ Flagged for follow-up' : 'Flag for follow-up'}
            </Btn>
          </>
        }
      />
      <Fault text={fault} />

      <LeadBanner
        lead={lead}
        age={age}
        stale={stale}
        onClient={toClient}
        onToggleFlag={toggleFlag}
      />

      <div className="two">
        <div>
          <Card>
            <div className="ch">
              <h2>Notes</h2>
              <div className="r gr text-small">
                {lead.notes.length} · last {age} day{age === 1 ? '' : 's'} ago
              </div>
            </div>
            <CardBody>
              <Form form={note} onSubmit={addNote}>
                <FormAlert alert={alert} bottom={10} />
                <Textarea
                  label="Add a note"
                  id="lead-note"
                  placeholder="What happened — what they said, what you quoted, what you agreed"
                  value={draft}
                  onChange={(e) => note.setValue('t', e.target.value, { shouldDirty: true })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault()
                      e.currentTarget.form?.requestSubmit()
                    }
                  }}
                />
                <Inline wrap gap={9} className="mt-2.5">
                  <Btn size="sm" submit disabled={!draft.trim()} why="Write a note first.">
                    Add note
                  </Btn>
                  <Field
                    layout="wrap"
                    style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--t-small)' }}
                    className="gr"
                    label=" Keep flagged for follow-up"
                  >
                    <Checkbox field checked={!!lead.flag} onChange={toggleFlag} />
                  </Field>
                  <span className="gr text-label ml-auto">
                    Adding a note resets the quiet clock
                  </span>
                </Inline>
                <SaveState zone={TZ} className="mt-2" />
              </Form>
            </CardBody>
            <Rows bare>
              {notes.map((n, i) => (
                <div
                  className="rw grid-cols-[32px_1fr_auto] items-start"
                  key={`${n.at.getTime()}-${i}`}
                >
                  <span className="ava w-7 h-7 text-mini">
                    {initials(whoName(n.w ?? n.who ?? ''))}
                  </span>
                  <span>
                    <div className="text-body">{n.t}</div>
                    <div className="sd">{whoName(n.w ?? n.who ?? '')}</div>
                  </span>
                  <span className="text-right">
                    <div className="mono gr text-label">
                      {fmtDate(n.at)}
                    </div>
                    <div className="sd">
                      {daysSince(n.at)} day{daysSince(n.at) === 1 ? '' : 's'} ago
                    </div>
                  </span>
                </div>
              ))}
            </Rows>
          </Card>
        </div>

        <aside>
          <LeadContacts contacts={lead.contacts} onEdit={editContact} />

          <Card padded top={16}>
            <Label>Lead</Label>
            <KeyValues
              rows={[
                ['Status', <Chip kind={kind}>{label}</Chip>],
                ['Owner', whoName(lead.own)],
                ['Location', lead.loc],
                ...(can('pricing') ? [['Deal value', lead.deal ? <span className="mono">{money(lead.deal)}</span> : '—'] satisfies [ReactNode, ReactNode]] : []),
                ['First contact', <span className="mono">{firstContact ? fmtDate(firstContact) : '—'}</span>],
                ['Last contact', <span className="mono">{fmtDate(lastTouch(lead))}</span>],
                ['Notes', String(lead.notes.length)],
              ]}
            />
            <Btn variant="outline" size="sm" className="w-full mt-3" onClick={editLead}>
              Edit details
            </Btn>
          </Card>
        </aside>
      </div>
    </>
  )
}

export default function Guarded() {
  const server = useLeadBook().server
  return (
    <RequireCap cap="pricing">
      <ServerScreen title="Lead" needs={['leads.view']} connected={server} server={<ServerLeadDetail />} seed={<LeadDetail />} />
    </RequireCap>
  )
}
