import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { Seg } from '@/shared/ui/Tabs'
import { useSearch } from '@tanstack/react-router'
import { LeadsView, type LeadRow } from './LeadsView'
import { STALE_BAD, STALE_WARN } from '@/data/business'
import { telOf } from '@/shared/editors/ReachLink'
import { LSTATUS } from '@/data/budget'
import { fmtDate, labelOf, money } from '@/shared/lib/format'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { whoName } from '@/domain/people/roster'
import { followUpCount, isStale, lastTouch, leadAge, needsFollowUp, nextFollowUp, staleness, useLeads } from '@/domain/leads/leads'
import { loseLead, moveLeadOnBoard } from '@/domain/leads/leadWrites'
import { Note } from '@/shared/ui/Layout'
import { ServerLeads } from './ServerLeads'
import type { Lead } from '@/data/types'
import { useLeadBook } from '@/domain/leads/leadBook'
import { useSession } from '@/domain/auth/SessionProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { HANDLED } from '@/shared/lib/kanban'
import { loseSpec } from './lostReason'
import { agoText } from './leadAgo'

const STAGES = Object.entries(LSTATUS).map(([k, v]) => [k, v[0]] as const)

function Leads() {
  const navigate = useGo()
  const { view: wanted } = useSearch({ from: '/leads' })
  const view = wanted === 'board' ? 'board' : 'list'
  const [pill, setPill] = useState('all')
  const leads = useLeads()
  const { can, me } = useSession()
  const ask = useConfirm()
  const { toast } = useUi()
  const moveTo = (r: LeadRow, to: string) => {
    if (to !== 'lost') return moveLeadOnBoard(me, r.id, to as Lead['st'])
    ask(loseSpec(r.company, (why) => loseLead(me, r.id, why), (why) => toast({ title: `${r.company} moved to Lost`, rec: r.company, text: why })))
    return HANDLED
  }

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

  const order = [...leads].sort((a, b) => Number(needsFollowUp(b)) - Number(needsFollowUp(a)) || +lastTouch(a) - +lastTouch(b))
  const rows: LeadRow[] = order.map((l) => {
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
      contact: main?.n && main.n !== '—' ? main.n : main?.e ? 'No name yet' : '—',
      email: main?.e,
      phone: main?.p ? { text: main.p, href: telOf(main.p) } : undefined,
      owner: whoName(l.own),
      next: nextFollowUp(l),
      last: fmtDate(lastTouch(l)),
      idle: agoText(age),
      lastSort: +lastTouch(l),
      tone: tone === 'ok' ? undefined : tone,
      flag: l.flag ? 'Flagged' : isStale(l) ? 'Gone quiet' : null,
      deal: l.deal ? money(l.deal) : null,
      value: l.deal ? l.deal.toFixed(2) : null,
      keys: [l.st, ...(needsFollowUp(l) ? ['follow'] : []), ...(['won', 'lost'].includes(l.st) ? [] : ['open'])],
      search: `${l.co} ${l.loc} ${l.contacts.map((c) => `${c.n} ${c.e}`).join(' ')}`,
      onOpen: () => navigate({ to: '/leads/$leadId', params: { leadId: l.id } }),
    }
  })

  return (
    <>
      <PageHead
        title="Leads"
        actions={
          <>
            <Seg
              label="View"
              value={view}
              onChange={(v) => navigate({ to: '/leads', search: v === 'board' ? { view: 'board' } : {}, replace: true })}
              options={[['list', 'List'], ['board', 'Board']]}
            />
            <Btn variant="outline" onClick={exportLeads}>
              Export
            </Btn>
            <Btn onClick={() => navigate({ to: '/leads/new' })}>＋ Add lead</Btn>
          </>
        }
      />

      <p className="mb-3 flex flex-wrap items-baseline gap-x-1.5 text-sm">
        <span>
          <b className="tabular-nums">{open.length}</b> open
        </span>
        <span aria-hidden="true">·</span>
        {fu ? (
          <span className="text-warning-strong">
            <LinkButton className="h-auto p-0 align-baseline font-bold" aria-pressed={pill === 'follow'} onClick={() => setPill(pill === 'follow' ? 'all' : 'follow')}>
              {`${fu} need${fu === 1 ? 's' : ''} follow-up`}
            </LinkButton>
            : {flagged} flagged, {quiet} gone quiet
          </span>
        ) : (
          <span>none need follow-up</span>
        )}
        {pipeline && can('pricing') ? (
          <>
            <span aria-hidden="true">·</span>
            <span>
              <b className="font-mono tabular-nums">{money(pipeline)}</b> open pipeline
            </span>
          </>
        ) : null}
      </p>

      <LeadsView
        rows={rows}
        view={view}
        priced={can('pricing') && leads.some((l) => !!l.deal)}
        moves={{ onMove: moveTo }}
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
