import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { useUi } from '@/shared/ui/UiProvider'
import { usd } from '@/domain/clients/clients.map'
import { leadRefusal, useLeadBook } from '@/domain/leads/leadBook'
import { STATUS_LABEL, contactName, countsOf, idleText, isClosed, ownerName, visible } from '@/domain/leads/leads.map'
import { LeadImport } from './ServerLeadImport'

export function ServerLeads() {
  const navigate = useGo()
  const book = useLeadBook()
  const { account } = useSession()
  const staff = useStaff()
  const { openModal, closeModal, toast } = useUi()
  const [pill, setPill] = useState('all')
  const leads = book.leads
  const c = countsOf(leads)
  const refused = leadRefusal(book, 'Adding or importing leads')
  const me = account ? { id: account.account_id, name: account.name } : null
  const warn = book.settings?.stale_warn_days
  const bad = book.settings?.stale_bad_days

  const rows: DataRow[] = visible(leads, pill).map((l) => {
    const main = l.main_contact
    const [label, kind] = STATUS_LABEL[l.status]
    return {
      id: l.id,
      k: [l.status, ...(l.needs_follow_up ? ['follow'] : []), ...(isClosed(l.status) ? [] : ['open'])],
      onClick: () => navigate({ to: '/leads/$leadId', params: { leadId: l.id } }),
      label: `Open the ${l.company_name} lead`,
      search: `${l.company_name} ${l.location_note ?? ''} ${main ? `${contactName(main)} ${main.email ?? ''}` : ''}`,
      c: [
        { v: <b>{l.company_name}</b>, sort: l.company_name, s: `owned by ${ownerName(l.owner_id, staff, me)}` },
        { v: main ? contactName(main) : '—', s: main?.email ?? undefined },
        { raw: <span className="gr text-small">{l.location_note ?? '—'}</span> },
        { v: label, chip: kind },
        {
          v: idleText(l.days_idle),
          sort: l.days_idle,
          mono: true,
          s: l.expected_value && book.caps.priced ? usd(l.expected_value) : undefined,
          tone: l.staleness === 'bad' ? 'bad' : l.staleness === 'warn' ? 'warn' : undefined,
        },
        { raw: l.flagged ? <Chip kind="r">Flagged</Chip> : l.needs_follow_up ? <Chip kind="r">Follow up</Chip> : <span className="gr">—</span> },
      ],
    }
  })

  return (
    <>
      <PageHead
        title="Leads"
        sub="Firms you are trying to win. A lead that has gone quiet is the point of this screen."
        actions={
          <>
            <Btn
              variant="ghost"
              disabled={!!refused}
              title={refused ?? undefined}
              onClick={() =>
                openModal({
                  title: 'Import leads',
                  body: (
                    <LeadImport
                      onCancel={closeModal}
                      onDone={(m) => {
                        closeModal()
                        toast(m)
                      }}
                    />
                  ),
                })
              }
            >
              Import
            </Btn>
            <Btn disabled={!!refused} title={refused ?? undefined} onClick={() => navigate({ to: '/leads/new' })}>
              ＋ Add lead
            </Btn>
          </>
        }
      />
      {book.unread.includes('leads') ? (
        <Banner kind="d" icon="⚑" title="The leads could not be read from the server">
          Reload to try again. Changes are off until they load.
        </Banner>
      ) : null}
      {c.follow ? (
        <Banner
          kind="r"
          icon="◷"
          title={`${c.follow} lead${c.follow === 1 ? '' : 's'} need${c.follow === 1 ? 's' : ''} following up`}
          actions={
            <Btn variant="ghost" small onClick={() => setPill('follow')}>
              Show them
            </Btn>
          }
        >
          {c.flagged} flagged by hand, and {c.quiet} that {c.quiet === 1 ? 'has' : 'have'} gone quiet or reached a follow-up date.
        </Banner>
      ) : null}
      <DataTable
        noun="leads"
        min={960}
        search="Search company or contact"
        activePill={pill}
        onPill={setPill}
        pills={[
          { key: 'all', label: 'All', count: c.all },
          { key: 'follow', label: 'Needs follow-up', count: c.follow, urgent: true },
          { key: 'open', label: 'Open', count: c.open },
          ...Object.entries(STATUS_LABEL).map(([k, v]) => ({ key: k, label: v[0], count: leads.filter((l) => l.status === k).length })),
        ]}
        cols={[
          { l: 'Company', w: 210 },
          { l: 'Main contact', w: 210 },
          { l: 'Location', w: 130 },
          { l: 'Status', w: 130 },
          { l: 'Last contact', w: 150 },
          { l: 'Follow up', w: 110 },
        ]}
        rows={rows}
        emptyText="No leads match this filter."
      />
      <Note top={12}>
        {warn && bad ? `Amber after ${warn} days without contact, red after ${bad}. ` : ''}A lead also needs following up when its follow-up date arrives. Won, lost and “not now” leads are left alone.
      </Note>
    </>
  )
}
