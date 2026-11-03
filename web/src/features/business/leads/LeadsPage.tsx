import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Seg } from '@/shared/ui/Tabs'
import { useSearch } from '@tanstack/react-router'
import { LeadsView, type LeadRow } from './LeadsView'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { STALE_BAD, STALE_WARN } from '@/data/business'
import { LSTATUS } from '@/data/budget'
import { fmtDate, labelOf, money } from '@/shared/lib/format'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { whoName } from '@/domain/people/roster'
import { followUpCount, isStale, lastTouch, leadAge, needsFollowUp, staleness, useLeads } from '@/domain/leads/leads'
import { Note } from '@/shared/ui/Layout'
import { ServerLeads } from './ServerLeads'
import { useLeadBook } from '@/domain/leads/leadBook'
import { Banner } from '@/shared/ui/Banner'

const STAGES = Object.entries(LSTATUS).map(([k, v]) => [k, v[0]] as const)

function Leads() {
  const navigate = useGo()
  const notBuilt = useNotBuilt()
  const { view: wanted } = useSearch({ from: '/leads' })
  const view = wanted === 'board' ? 'board' : 'list'
  const [pill, setPill] = useState('all')
  const leads = useLeads()

  const fu = followUpCount(leads)
  const flagged = leads.filter((l) => l.flag && !['won', 'lost'].includes(l.st)).length
  const quiet = leads.filter((l) => isStale(l) && !l.flag).length
  const open = leads.filter((l) => !['won', 'lost'].includes(l.st))
  const pipeline = open.reduce((a, l) => a + (l.deal ?? 0), 0)

  const exportLeads = () =>
    downloadCSV(csvName('leads'), [
      ['Company', 'Location', 'Status', 'Owner', 'Main contact', 'Email', 'Last contact', 'Days', 'Follow up'],
      ...leads.map((l) => {
        const main = l.contacts.find((c) => c.main) ?? l.contacts[0]
        return [
          l.co,
          l.loc,
          labelOf(LSTATUS, l.st)[0],
          whoName(l.own),
          main?.n ?? '',
          main?.e ?? '',
          fmtDate(lastTouch(l)),
          leadAge(l),
          l.flag ? 'Flagged' : isStale(l) ? 'Gone quiet' : '',
        ]
      }),
    ])

  const rows: LeadRow[] = leads.map((l) => {
    const main = l.contacts.find((c) => c.main) ?? l.contacts[0]
    const age = leadAge(l)
    const tone = staleness(l)
    const [label, kind] = labelOf(LSTATUS, l.st)
    return {
      id: l.id,
      company: l.co,
      stage: l.st,
      label,
      kind,
      location: l.loc,
      contact: main?.n ?? '—',
      email: main?.e,
      sub: `${l.contacts.length} contact${l.contacts.length === 1 ? '' : 's'} · ${l.notes.length} note${l.notes.length === 1 ? '' : 's'}`,
      last: fmtDate(lastTouch(l)),
      idle: `${age} day${age === 1 ? '' : 's'} ago`,
      lastSort: +lastTouch(l),
      tone: tone === 'ok' ? undefined : tone,
      flag: l.flag ? 'Flagged' : isStale(l) ? 'Gone quiet' : null,
      deal: l.deal ? money(l.deal) : null,
      keys: [l.st, ...(needsFollowUp(l) ? ['follow'] : []), ...(['won', 'lost'].includes(l.st) ? [] : ['open'])],
      search: `${l.co} ${l.loc} ${l.contacts.map((c) => `${c.n} ${c.e}`).join(' ')}`,
      onOpen: () => navigate({ to: '/leads/$leadId', params: { leadId: l.id } }),
    }
  })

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
              onChange={(v) => navigate({ to: '/leads', search: v === 'board' ? { view: 'board' } : {}, replace: true })}
              options={[['list', 'List'], ['board', 'Board']]}
            />
            <Btn
              variant="outline"
              onClick={() =>
                notBuilt(
                  'Importing a CSV',
                  'a file picker and a column mapper — the same one Bulk import uses',
                  exportLeads,
                )
              }
            >
              Import
            </Btn>
            <Btn onClick={() => navigate({ to: '/leads/new' })}>＋ Add lead</Btn>
          </>
        }
      />

      {fu ? (
        <Banner
          tone="warning"
          title={`${fu} lead${fu === 1 ? '' : 's'} need${fu === 1 ? 's' : ''} following up`}
          action={
            <Btn variant="outline" size="sm" onClick={() => setPill('follow')}>
              Show them
            </Btn>
          }
        >
          {flagged} flagged by hand, and {quiet} that {quiet === 1 ? 'has' : 'have'} simply gone quiet — no contact in over {STALE_WARN} days.
          <div className="mt-1 text-small">
            There are no due dates to keep up to date. A lead goes amber on its own once it has been left long enough.
          </div>
        </Banner>
      ) : null}

      <Kpis style={{ marginBottom: 16 }}>
        <Kpi title="Open leads" value={open.length} detail="New, Contacted, Interested or Not now" icon="target" />
        <Kpi title="Need following up" value={fu} tone={fu ? 'warn' : undefined} detail="flagged or gone quiet" icon="clock" onClick={() => setPill('follow')} />
        <Kpi title="Open pipeline" value={pipeline ? money(pipeline) : '—'} detail={pipeline ? 'a year of work, if every one is won' : 'no deal values recorded'} icon="star" />
      </Kpis>

      <LeadsView
        rows={rows}
        view={view}
        priced
        stages={STAGES}
        pill={pill}
        onPill={setPill}
        pills={[
          { key: 'all', label: 'All', count: leads.length },
          { key: 'follow', label: 'Needs follow-up', count: fu, urgent: true },
          { key: 'open', label: 'Open', count: open.length },
          ...STAGES.map(([k, label]) => ({ key: k, label, count: leads.filter((l) => l.st === k).length })),
        ]}
      />

      <Note top={12}>
        Amber after {STALE_WARN} days without contact, red after {STALE_BAD}. Won, lost and “not now” leads are left alone.
      </Note>
    </>
  )
}

export default function LeadsRoute() {
  const server = useLeadBook().server
  return (
    <RequireCap cap="pricing">
      <ServerScreen title="Leads" needs={['leads.view']} connected={server} server={<ServerLeads />} seed={<Leads />} />
    </RequireCap>
  )
}
