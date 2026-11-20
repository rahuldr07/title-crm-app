import { useRef } from 'react'
import { useParams } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Btn } from '@/shared/ui/Button'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { ClientForm } from '@/shared/editors/ClientForm'
import { LSTATUS } from '@/data/budget'
import { STALE_WARN } from '@/data/business'
import type { Lead } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { whoName } from '@/domain/people/roster'
import { labelOf, money } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { isStale, leadAge, leadById, useLeads } from '@/domain/leads/leads'
import { convertLead, loseLead, losing, updateLead } from '@/domain/leads/leadWrites'
import { useLeadBook } from '@/domain/leads/leadBook'
import { loseSpec } from '@/features/business/clients/lostReason'
import { agoText } from '@/features/business/clients/leadAgo'
import { ContactForm } from './ContactForm'
import { LeadContacts } from './LeadContacts'
import { LeadForm } from './LeadForm'
import { ProspectBody } from './ProspectBody'
import { ServerLeadDetail } from './ServerLeadDetail'
import { clientDraft, seedFeed } from './leadDetail'

const OPEN = (['new', 'contacted', 'interested', 'notnow'] as const).map((k) => [k, labelOf(LSTATUS, k)[0]] as const)

function LeadDetail() {
  const { leadId } = useParams({ from: '/clients/prospects/$leadId' })
  const go = useGo()
  const { me, can } = useSession()
  const { toast, openModal, closeModal } = useUi()
  const ask = useConfirm()
  const leads = useLeads()
  const [fault, refuse] = useRefusal()
  const winning = useRef(false)

  const lead = leadById(leadId, leads)
  if (!lead) return <NotFoundRecord what="prospect" backTo="/clients" backLabel="Clients" search={{ view: 'prospects' }} />

  const edit = (fn: (l: Lead) => Lead): string | null => updateLead(me, leadId, fn)
  const undoTo = (was: Partial<Lead>) => ({ label: 'Undo', undo: true, on: () => void refuse(edit((l) => ({ ...l, ...was }))) })
  const priced = can('pricing')
  const age = leadAge(lead)
  const owner = whoName(lead.own)
  const place = lead.loc && lead.loc !== '—' ? lead.loc : null
  const openClient = lead.client ? () => go({ to: '/clients/$clientCode', params: { clientCode: lead.client ?? '' } }) : null
  const state = lead.client ? 'client' : lead.st === 'lost' ? 'lost' : 'open'
  const label = labelOf(LSTATUS, lead.st)[0]

  const win = () => {
    if (winning.current) return
    const was = { st: lead.st, flag: !!lead.flag }
    if (lead.st !== 'won' && !refuse(edit((l) => ({ ...l, st: 'won', flag: false })))) return
    winning.current = true
    openModal({
      title: `Make ${lead.co} a client`,
      body: (
        <ClientForm
          draft={clientDraft(lead)}
          save={(next) => convertLead(me, leadId, next)}
          onCancel={closeModal}
          onDone={(spec) => {
            closeModal()
            toast({ title: `${lead.co} is a client now`, rec: spec.rec ?? lead.co, link: { label: 'Open the client page', on: () => go({ to: '/clients/$clientCode', params: { clientCode: spec.rec ?? lead.co } }) } })
          }}
        />
      ),
      onClose: () => {
        winning.current = false
        if (!leadById(leadId)?.client && was.st !== 'won') updateLead(me, leadId, (l) => ({ ...l, ...was }))
      },
    })
  }

  const editContact = (index: number) => {
    const existing = index >= 0 ? lead.contacts[index] : undefined
    openModal({
      title: index >= 0 ? 'Edit contact' : `Add a contact at ${lead.co}`,
      body: (
        <ContactForm
          id="lc-form"
          initial={{ n: '', role: '', e: '', p: '', ...existing, main: !!existing?.main }}
          onSave={(held) => {
            const refused = edit((l) => {
              const others = held.main ? l.contacts.map((c) => ({ ...c, main: false })) : l.contacts
              return { ...l, contacts: index >= 0 && others[index] ? others.map((c, i) => (i === index ? { ...c, ...held } : c)) : [...others, held] }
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

  const makeMain = (index: number) => {
    if (refuse(edit((l) => ({ ...l, contacts: l.contacts.map((c, i) => ({ ...c, main: i === index })) }))))
      toast({ title: `${lead.contacts[index]?.n ?? 'Contact'} is the main contact`, rec: lead.co, action: undoTo({ contacts: lead.contacts }) })
  }

  const removeContact = (index: number) => {
    const gone = lead.contacts[index]
    const ok = refuse(
      edit((l) => {
        const left = l.contacts.filter((_, i) => i !== index)
        return { ...l, contacts: gone?.main && left[0] ? [{ ...left[0], main: true }, ...left.slice(1)] : left }
      }),
    )
    if (ok) toast({ title: `${gone?.n || gone?.e || 'Contact'} removed`, rec: lead.co, action: undoTo({ contacts: lead.contacts }) })
  }

  const editLead = () =>
    openModal({
      title: `Edit ${lead.co}`,
      body: (
        <LeadForm
          id="ld-form"
          initial={{ co: lead.co, loc: lead.loc, st: lead.st, own: lead.own, deal: lead.deal ? String(lead.deal) : '', lost: '' }}
          onSave={(held) => {
            const refused = edit((l) => {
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

  return (
    <ProspectBody
      facts={{
        name: lead.co,
        sub: [state === 'client' ? 'Client' : state === 'lost' ? 'Lost' : `Prospect · ${label}`, place, `${owner} looks after it`, ...(priced && lead.deal ? [`worth about ${money(lead.deal)} a year`] : [])].filter(Boolean).join(' · '),
        stage: lead.st,
        stages: OPEN,
        state,
        lost: lead.lost ?? null,
        client: openClient,
        last: `${agoText(age)} · ${isStale(lead) ? 'gone quiet' : `counts as gone quiet after ${STALE_WARN} days`}`,
        deal: priced && lead.deal ? money(lead.deal) : null,
        flagged: !!lead.flag,
        clockDays: STALE_WARN,
        quiet: isStale(lead) ? age : null,
        kinds: null,
        feed: seedFeed(lead.notes),
        refused: null,
        winRefused: null,
        more: [{ label: 'Edit details', onSelect: editLead }],
        contacts: <LeadContacts contacts={lead.contacts} onEdit={editContact} onMain={makeMain} onRemove={removeContact} />,
        fault,
        ...(state === 'lost'
          ? {
              reopen: () => {
                const refused = edit((l) => ({ ...l, st: 'contacted' }))
                if (!refused) toast({ title: 'Reopened as a prospect', rec: lead.co })
                return Promise.resolve(refused)
              },
            }
          : {}),
      }}
      writes={{
        note: (_kind, t) => {
          const refused = edit((l) => ({ ...l, notes: [...l.notes, { w: me.id, at: now(), t }] }))
          if (!refused) toast({ title: 'Added to activity', rec: lead.co, text: 'The follow-up clock starts again.' })
          return Promise.resolve(refused)
        },
        stage: (to) => {
          const refused = edit((l) => ({ ...l, st: to as Lead['st'] }))
          if (!refused) toast({ title: `Stage saved: ${labelOf(LSTATUS, to)[0]}`, rec: lead.co, action: undoTo({ st: lead.st }) })
          return Promise.resolve(refused)
        },
        flag: (on) => {
          const refused = edit((l) => ({ ...l, flag: on }))
          if (!refused) toast({ title: on ? 'Flagged for follow-up' : 'Flag cleared', rec: lead.co, action: undoTo({ flag: !!lead.flag }) })
          return Promise.resolve(refused)
        },
        lose: () => ask(loseSpec(lead.co, (why) => loseLead(me, leadId, why), (why) => toast({ title: `${lead.co} marked lost`, rec: lead.co, text: why, action: undoTo({ st: lead.st, flag: !!lead.flag }) }))),
        win,
      }}
    />
  )
}

export default function Guarded() {
  const server = useLeadBook().server
  return (
    <RequireCap cap="pricing">
      <ServerScreen title="Prospect" needs={['leads.view']} connected={server} server={<ServerLeadDetail />} seed={<LeadDetail />} />
    </RequireCap>
  )
}
