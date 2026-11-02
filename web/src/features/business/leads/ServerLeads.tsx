import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Seg } from '@/shared/ui/Tabs'
import { useSearch } from '@tanstack/react-router'
import { LeadsView, type LeadRow } from './LeadsView'
import { sumMoney } from '@/domain/invoices/invoices.map'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { useUi } from '@/shared/ui/UiProvider'
import { usd } from '@/domain/clients/clients.map'
import { leadRefusal, useLeadBook } from '@/domain/leads/leadBook'
import { STATUS_LABEL, contactName, countsOf, idleText, isClosed, ownerName } from '@/domain/leads/leads.map'
import { LeadImport } from './ServerLeadImport'
import { blockedBy } from '@/shared/lib/buttonProps'

export function ServerLeads() {
  const navigate = useGo()
  const book = useLeadBook()
  const { account } = useSession()
  const staff = useStaff()
  const { openModal, closeModal, toast } = useUi()
  const { view: wanted } = useSearch({ from: '/leads' })
  const view = wanted === 'list' ? 'list' : 'board'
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
      sub: `owned by ${ownerName(l.owner_id, staff, me)}`,
      last: idleText(l.days_idle),
      idle: idleText(l.days_idle),
      lastSort: l.days_idle,
      tone: l.staleness === 'bad' ? 'bad' : l.staleness === 'warn' ? 'warn' : undefined,
      flag: l.flagged ? 'Flagged' : l.needs_follow_up ? 'Follow up' : null,
      deal: l.expected_value ? usd(l.expected_value) : null,
      keys: [l.status, ...(l.needs_follow_up ? ['follow'] : []), ...(isClosed(l.status) ? [] : ['open'])],
      search: `${l.company_name} ${l.location_note ?? ''} ${main ? `${contactName(main)} ${main.email ?? ''}` : ''}`,
      onOpen: () => navigate({ to: '/leads/$leadId', params: { leadId: l.id } }),
    }
  })
  const pipeline = sumMoney(leads.filter((l) => !isClosed(l.status) && l.expected_value).map((l) => l.expected_value ?? '0'))

  return (
    <>
      <PageHead
        title="Leads"
        sub="Firms you are trying to win. A lead that has gone quiet is the point of this screen."
        actions={
          <>
            <Seg
              label="View"
              value={view}
              onChange={(v) => navigate({ to: '/leads', search: v === 'list' ? { view: 'list' } : {}, replace: true })}
              options={[['board', 'Board'], ['list', 'List']]}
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
      <Kpis style={{ marginBottom: 16 }}>
        <Kpi title="Open leads" value={c.open} detail="New, Contacted, Interested or Not now" icon="target" />
        <Kpi title="Need following up" value={c.follow} tone={c.follow ? 'warn' : undefined} detail="flagged, quiet or due" icon="clock" onClick={() => setPill('follow')} />
        {book.caps.priced ? <Kpi title="Open pipeline" value={pipeline === '0.00' ? '—' : usd(pipeline)} detail={pipeline === '0.00' ? 'no expected values recorded' : 'a year of work, if every one is won'} icon="star" /> : null}
      </Kpis>
      <LeadsView
        rows={rows}
        view={view}
        priced={book.caps.priced}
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
        {warn && bad ? `Amber after ${warn} days without contact, red after ${bad}. ` : ''}A lead also needs following up when its follow-up date arrives. Won, lost and “not now” leads are left alone.
      </Note>
    </>
  )
}
