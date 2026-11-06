import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import type { ReactNode } from 'react'
import { useWatch } from 'react-hook-form'
import { useParams } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { KeyValues, Timeline } from '@/shared/ui/DetailList'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { LSTATUS } from '@/data/budget'
import { STALE_WARN } from '@/data/business'
import { whoName } from '@/domain/people/roster'
import { daysSince, fmtDate, labelOf, money, TZ } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { isStale, lastTouch, leadAge, leadById, useLeads } from '@/domain/leads/leads'
import { convertLead, loseLead, losing, updateLead } from '@/domain/leads/leadWrites'
import { useConfirm } from '@/shared/ui/Confirm'
import { loseSpec } from '@/features/business/leads/lostReason'
import { useClientEditor } from '@/shared/editors/useClientEditor'
import type { Lead } from '@/data/types'
import { Form, FormAlert, SaveState } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Inline } from '@/shared/ui/Layout'
import { ServerLeadDetail } from '@/features/business/leads/ServerLeadDetail'
import { useLeadBook } from '@/domain/leads/leadBook'
import { ContactForm } from './ContactForm'
import { LeadBanner } from './LeadBanner'
import { LeadContacts } from './LeadContacts'
import { LeadForm } from './LeadForm'
import { clientDraft, firstContact as firstOf, newestFirst } from './leadDetail'
import { agoText } from '@/features/business/leads/leadAgo'
import { noteSchema } from './leadForms'

function LeadDetail() {
  const { leadId } = useParams({ from: '/leads/$leadId' })
  const navigate = useGo()
  const { me, can } = useSession()
  const { toast, openModal, closeModal } = useUi()
  const { editClient } = useClientEditor()
  const ask = useConfirm()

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

  const undoTo = (was: Partial<Pick<Lead, 'st' | 'flag' | 'lost' | 'contacts'>>) => ({ label: 'Undo', undo: true, on: () => edit((l) => ({ ...l, ...was })) })

  const setStatus = (v: Lead['st']) => {
    if (v === lead.st) return
    if (v === 'lost') {
      const back = undoTo({ st: lead.st, flag: !!lead.flag })
      return ask(loseSpec(lead.co, (why) => loseLead(me, leadId, why), (why) => toast({ title: 'Marked lost', rec: lead.co, text: why, action: back })))
    }
    if (edit((l) => ({ ...l, st: v, flag: v === 'won' ? false : !!l.flag })))
      toast({ title: `Status changed to ${labelOf(LSTATUS, v)[0]}`, rec: lead.co, action: undoTo({ st: lead.st, flag: !!lead.flag, lost: lead.lost }) })
  }

  const toggleFlag = () => {
    const on = !lead.flag
    if (edit((l) => ({ ...l, flag: on }))) toast({ title: on ? 'Flagged for follow-up' : 'Flag cleared', rec: lead.co, action: undoTo({ flag: !!lead.flag }) })
  }

  const makeMain = (index: number) => {
    if (edit((l) => ({ ...l, contacts: l.contacts.map((c, i) => ({ ...c, main: i === index })) })))
      toast({ title: `${lead.contacts[index]?.n ?? 'Contact'} is the main contact`, rec: lead.co, action: undoTo({ contacts: lead.contacts }) })
  }

  const removeContact = (index: number) => {
    if (lead.contacts.length < 2) return
    const gone = lead.contacts[index]
    if (edit((l) => {
      const left = l.contacts.filter((_, i) => i !== index)
      return { ...l, contacts: gone?.main && left[0] ? [{ ...left[0], main: true }, ...left.slice(1)] : left }
    }))
      toast({ title: `${gone?.n || gone?.e || 'Contact'} removed`, rec: lead.co, action: undoTo({ contacts: lead.contacts }) })
  }

  const addNote = ({ t }: { t: string }) => {
    if (!t) return alert.fail('A note needs something in it')
    const refused = updateLead(me, leadId, (l) => ({ ...l, notes: [...l.notes, { w: me.id, at: now(), t }] }))
    if (refused) return alert.fail(refused)
    note.reset({ t: '' })
    toast({ title: 'Note added', rec: lead.co, text: 'The quiet clock resets.' })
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
            toast({ title: index >= 0 ? `${held.n || held.e} saved` : `${held.n || held.e} added`, rec: lead.co })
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
          initial={{ co: lead.co, loc: lead.loc, st: lead.st, own: lead.own, deal: lead.deal ? String(lead.deal) : '', lost: '' }}
          onSave={(held) => {
            const refused = updateLead(me, leadId, (l) => {
              const next: Lead = { ...l, co: held.co, loc: held.loc || '—', st: held.st, own: held.own, deal: held.deal || undefined, flag: ['won', 'lost'].includes(held.st) ? false : !!l.flag }
              return held.st === 'lost' && l.st !== 'lost' ? losing(me.id, held.lost)(next) : next
            })
            if (refused) return refused
            closeModal()
            toast({ title: `${held.co} saved`, rec: held.co })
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
              className="w-fit min-w-36"
              value={lead.st}
              onChange={setStatus}
              options={Object.entries(LSTATUS).map(([k, v]) => [k as Lead['st'], v[0]] as const)}
            />
            <Btn variant="outline" aria-pressed={!!lead.flag} onClick={toggleFlag}>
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

      <div className="grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_320px] min-[1081px]:grid-rows-[auto_1fr]">
        <div className="min-[1081px]:col-start-2 min-[1081px]:row-start-1">
          <LeadContacts contacts={lead.contacts} onEdit={editContact} onMain={makeMain} onRemove={removeContact} />
        </div>
        <div className="min-w-0 min-[1081px]:col-start-1 min-[1081px]:row-span-2 min-[1081px]:row-start-1">
          <Card>
            <CardHead
              title="Notes"
              actions={
                <span className="text-13 text-muted-foreground">
                  {lead.notes.length} · last {agoText(age)}
                </span>
              }
            />
            <CardBody>
              <Form form={note} onSubmit={addNote}>
                <FormAlert alert={alert} bottom={10} />
                <Textarea
                  label="Add a note"
                  id="lead-note"
                  placeholder="What happened: what they said, what you quoted, what you agreed"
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
                  <span className="text-13 text-muted-foreground ml-auto">
                    Adding a note restarts the {STALE_WARN}-day clock
                  </span>
                </Inline>
                <SaveState zone={TZ} />
              </Form>
            </CardBody>
            <CardBody>
              <Timeline
                entries={notes.map((n, i) => ({
                  id: `${n.at.getTime()}-${i}`,
                  when: (
                    <>
                      {fmtDate(n.at)}
                      <br />
                      {agoText(daysSince(n.at))}
                    </>
                  ),
                  who: whoName(n.w ?? n.who ?? ''),
                  what: ` ${n.t}`,
                }))}
              />
            </CardBody>
          </Card>
        </div>

        <aside className="min-[1081px]:col-start-2 min-[1081px]:row-start-2">
          <Card>
            <CardHead title="Details" />
            <CardBody>
            <KeyValues
              rows={[
                ['Owner', whoName(lead.own)],
                ['Location', lead.loc],
                ...(can('pricing') ? [['Deal value', lead.deal ? <span className="font-mono tabular-nums">{money(lead.deal)}</span> : '—'] satisfies [ReactNode, ReactNode]] : []),
                ['First contact', <span className="font-mono tabular-nums">{firstContact ? fmtDate(firstContact) : '—'}</span>],
                ['Last contact', <span className="font-mono tabular-nums">{fmtDate(lastTouch(lead))}</span>],
                ['Notes', String(lead.notes.length)],
              ]}
            />
            <Btn variant="outline" size="sm" className="w-full mt-3" onClick={editLead}>
              Edit details
            </Btn>
            </CardBody>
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
