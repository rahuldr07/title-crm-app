import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Seg } from '@/shared/ui/Tabs'
import { useSearch } from '@tanstack/react-router'
import { telOf } from '@/shared/editors/ReachLink'
import { LeadsView, type LeadMoves, type LeadRow } from './LeadsView'
import { LoseModal, WinModal } from './detail/ServerLeadDetail'
import { useLeadWrites } from '@/domain/leads/useLeadsServer'
import { HANDLED } from '@/shared/lib/kanban'
import type { LeadStatus } from '@/domain/leads/leads.api'
import { sumMoney } from '@/domain/invoices/invoices.map'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { useUi } from '@/shared/ui/UiProvider'
import { usd } from '@/domain/clients/clients.map'
import { leadRefusal, useLeadBook } from '@/domain/leads/leadBook'
import { STATUS_LABEL, boardStep, contactName, countsOf, idleText, isClosed, ownerName } from '@/domain/leads/leads.map'
import { LeadImport } from './ServerLeadImport'
import { blockedBy } from '@/shared/lib/buttonProps'

export function ServerLeads() {
  const navigate = useGo()
  const book = useLeadBook()
  const { account } = useSession()
  const staff = useStaff()
  const { openModal, closeModal, toast } = useUi()
  const { view: wanted } = useSearch({ from: '/clients' })
  const view = wanted === 'board' ? 'board' : 'list'
  const [pill, setPill] = useState('all')
  const leads = book.leads
  const c = countsOf(leads)
  const refused = leadRefusal(book, 'Adding or importing leads')
  const me = account ? { id: account.account_id, name: account.name } : null
  const warn = book.settings?.stale_warn_days
  const bad = book.settings?.stale_bad_days

  const stages = Object.entries(STATUS_LABEL).map(([k, v]) => [k, v[0]] as const)
  const rows: LeadRow[] = leads.map((l) => {
    const main = l.main_contact
    const [label, kind] = STATUS_LABEL[l.status]
    return {
      id: l.id,
      company: l.company_name,
      stage: l.status,
      label,
      kind,
      location: l.location_note ?? '—',
      contact: main ? contactName(main) : '—',
      email: main?.email ?? undefined,
      phone: main?.phone ? { text: main.phone, href: telOf(main.phone) } : undefined,
      owner: ownerName(l.owner_id, staff, me),
      next: isClosed(l.status) || l.status === 'not_now' ? null : l.needs_follow_up ? 'Follow up now' : warn ? `Follow up in ${Math.max(0, warn - l.days_idle)}d` : null,
      last: '',
      idle: idleText(l.days_idle),
      lastSort: l.days_idle,
      tone: l.staleness === 'bad' ? 'bad' : l.staleness === 'warn' ? 'warn' : undefined,
      flag: l.flagged ? 'Flagged' : l.needs_follow_up ? 'Follow up' : null,
      deal: l.expected_value ? usd(l.expected_value) : null,
      value: l.expected_value ?? null,
      keys: [l.status, ...(l.needs_follow_up ? ['follow'] : []), ...(isClosed(l.status) ? [] : ['open'])],
      search: `${l.company_name} ${l.location_note ?? ''} ${main ? `${contactName(main)} ${main.email ?? ''}` : ''}`,
      onOpen: () => navigate({ to: '/clients/prospects/$leadId', params: { leadId: l.id } }),
    }
  })
  const writes = useLeadWrites()
  const stepOf = (r: LeadRow, to: string) => {
    const lead = leads.find((l) => l.id === r.id)
    if (!lead) return { lead, step: { refused: 'That lead is no longer on the server. Reload to try again.' } }
    return { lead, step: boardStep(lead.status, to as LeadStatus, { change: leadRefusal(book, 'Changing this lead'), win: leadRefusal(book, 'Winning a lead', 'clients') }) }
  }
  const done = (m: string | null, rec: string) => {
    closeModal()
    if (m) toast({ title: m, rec })
  }
  const moves: LeadMoves = {
    canMove: (r, to) => {
      const { step } = stepOf(r, to)
      return 'refused' in step ? step.refused : null
    },
    onMove: async (r, to) => {
      const { lead, step } = stepOf(r, to)
      if ('refused' in step || !lead) return 'refused' in step ? step.refused : null
      if ('open' in step) {
        const onClose = (m: string | null) => done(m, lead.company_name)
        openModal(step.open === 'win' ? { title: `Win ${lead.company_name}`, body: <WinModal lead={lead} onClose={onClose} /> } : { title: `Mark ${lead.company_name} lost`, body: <LoseModal lead={lead} onClose={onClose} /> })
        return HANDLED
      }
      const { from } = step
      const out = await writes.change(lead.id, { status: step.change })
      if (out.error) return out.error
      return { undo: async () => (await writes.change(lead.id, { status: from })).error }
    },
  }
  const pipeline = sumMoney(leads.filter((l) => !isClosed(l.status) && l.expected_value).map((l) => l.expected_value ?? '0'))

  return (
    <>
      <PageHead
        band
        title="Leads"
        actions={
          <>
            <Seg
              label="View"
              value={view}
              onChange={(v) => navigate({ to: '/clients', search: v === 'board' ? { part: 'prospects', view: 'board' } : { part: 'prospects' }, replace: true })}
              options={[['list', 'List'], ['board', 'Board']]}
            />
            <Btn
              variant="outline"
              {...blockedBy(refused)}
              onClick={() =>
                openModal({
                  title: 'Import leads',
                  body: (
                    <LeadImport
                      onCancel={closeModal}
                      onDone={(m) => {
                        closeModal()
                        toast({ title: m, rec: 'Lead import' })
                      }}
                    />
                  ),
                })
              }
            >
              Import
            </Btn>
            <Btn {...blockedBy(refused)} onClick={() => navigate({ to: '/leads/new' })}>
              ＋ Add lead
            </Btn>
          </>
        }
        figures={
          <Kpis strip>
            <Kpi title="Open leads" value={c.open} detail="New, Contacted, Interested or Not now" icon="target" />
            <Kpi title="Need following up" value={c.follow} tone={c.follow ? 'warn' : undefined} detail="flagged, quiet or due" icon="clock" onClick={() => setPill('follow')} />
            {book.caps.priced ? <Kpi title="Open pipeline" value={pipeline === '0.00' ? '—' : usd(pipeline)} detail={pipeline === '0.00' ? 'no deal values recorded' : 'a year of work, if every one is won'} icon="star" /> : null}
          </Kpis>
        }
      />
      {book.unread.includes('leads') ? (
        <Banner tone="danger" title="The leads could not be read from the server">
          Reload to try again. Changes are off until they load.
        </Banner>
      ) : null}
      {c.follow ? (
        <Banner
          tone="warning"
         
          title={`${c.follow} lead${c.follow === 1 ? '' : 's'} need${c.follow === 1 ? 's' : ''} following up`}
          action={
            <Btn variant="outline" size="sm" onClick={() => setPill('follow')}>
              Show them
            </Btn>
          }
        >
          {c.flagged} flagged by hand, and {c.quiet} that {c.quiet === 1 ? 'has' : 'have'} gone quiet or reached a follow-up date.
        </Banner>
      ) : null}
      <LeadsView
        rows={rows}
        view={view}
        priced={book.caps.priced}
        moves={moves}
        stages={stages}
        pill={pill}
        onPill={setPill}
        pills={[
          { key: 'all', label: 'All', count: c.all },
          { key: 'follow', label: 'Needs follow-up', count: c.follow, urgent: true },
          { key: 'open', label: 'Open', count: c.open },
          ...stages.map(([k, label]) => ({ key: k, label, count: leads.filter((l) => l.status === k).length })),
        ]}
      />
      <Note top={12}>
        {warn && bad ? `Amber after ${warn} days without contact, red after ${bad}. ` : ''}Also due on its follow-up date.
      </Note>
    </>
  )
}
