import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { STALE_BAD, STALE_WARN } from '@/data/business'
import { LSTATUS } from '@/data/budget'
import { fmtDate, labelOf } from '@/shared/lib/format'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { whoName } from '@/domain/people/roster'
import { followUpCount, isStale, lastTouch, leadAge, needsFollowUp, staleness, useLeads } from '@/domain/leads/leads'
import { Note } from '@/shared/ui/Layout'
import { ServerLeads } from './ServerLeads'
import { useLeadBook } from '@/domain/leads/leadBook'

const COLS = [
  { l: 'Company', w: 210 },
  { l: 'Main contact', w: 210 },
  { l: 'Location', w: 130 },
  { l: 'Status', w: 130 },
  { l: 'Last contact', w: 150 },
  { l: 'Follow up', w: 110 },
]

function Leads() {
  const navigate = useGo()
  const notBuilt = useNotBuilt()
  const [pill, setPill] = useState('all')
  const leads = useLeads()

  const fu = followUpCount(leads)
  const flagged = leads.filter((l) => l.flag && !['won', 'lost'].includes(l.st)).length
  const quiet = leads.filter((l) => isStale(l) && !l.flag).length
  const open = leads.filter((l) => !['won', 'lost'].includes(l.st)).length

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

  const rows: DataRow[] = leads.map((l) => {
    const main = l.contacts.find((c) => c.main) ?? l.contacts[0]
    const age = leadAge(l)
    const tone = staleness(l)
    return {
      id: l.id,
      k: [
        l.st,
        ...(needsFollowUp(l) ? ['follow'] : []),
        ...(['won', 'lost'].includes(l.st) ? [] : ['open']),
      ],
      onClick: () => navigate({ to: '/leads/$leadId', params: { leadId: l.id } }),
      label: `Open the ${l.co} lead`,
      search: `${l.co} ${l.loc} ${l.contacts.map((c) => `${c.n} ${c.e}`).join(' ')}`,
      c: [
        {
          v: <b>{l.co}</b>,
          sort: l.co,
          s: `${l.contacts.length} contact${l.contacts.length === 1 ? '' : 's'} · ${l.notes.length} note${l.notes.length === 1 ? '' : 's'}`,
        },
        { v: main?.n ?? '—', s: main?.e },
        { raw: <span className="gr text-small">{l.loc}</span> },
        { v: labelOf(LSTATUS, l.st)[0], chip: labelOf(LSTATUS, l.st)[1] },
        {
          v: fmtDate(lastTouch(l)),
          sort: +lastTouch(l),
          mono: true,
          s: (
            <span className={tone === 'bad' ? 'bad' : tone === 'warn' ? 'warn' : undefined}>
              {age} day{age === 1 ? '' : 's'} ago
            </span>
          ),
        },
        {
          raw: l.flag ? (
            <Chip kind="r">Flagged</Chip>
          ) : isStale(l) ? (
            <Chip kind="r">Gone quiet</Chip>
          ) : (
            <span className="gr">—</span>
          ),
        },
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
        <div className="bnr r">
          <span className="bi">◷</span>
          <div>
            <div className="bt">
              {fu} lead{fu === 1 ? '' : 's'} need{fu === 1 ? 's' : ''} following up
            </div>
            {flagged} flagged by hand, and {quiet} that {quiet === 1 ? 'has' : 'have'} simply gone
            quiet — no contact in over {STALE_WARN} days.
            <div className="bs">
              There are no due dates to keep up to date. A lead goes amber on its own once it has been
              left long enough.
            </div>
          </div>
          <div className="ba">
            <Btn variant="outline" size="sm" onClick={() => setPill('follow')}>
              Show them
            </Btn>
          </div>
        </div>
      ) : null}

      <DataTable
        noun="leads"
        min={960}
        search="Search company or contact"
        activePill={pill}
        onPill={setPill}
        pills={[
          { key: 'all', label: 'All', count: leads.length },
          { key: 'follow', label: 'Needs follow-up', count: fu, urgent: true },
          { key: 'open', label: 'Open', count: open },
          ...Object.entries(LSTATUS).map(([k, v]) => ({
            key: k,
            label: v[0],
            count: leads.filter((l) => l.st === k).length,
          })),
        ]}
        cols={COLS}
        rows={rows}
        emptyText="No leads match this filter."
      />

      <Note top={12}>
        Amber after {STALE_WARN} days without contact, red after {STALE_BAD}. Won, lost and “not now”
        leads are left alone.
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
