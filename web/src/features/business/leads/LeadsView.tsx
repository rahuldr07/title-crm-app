import { useMemo, useState } from 'react'
import { LinkButton } from '@/shared/ui/Button'
import { QuickViews } from '@/shared/ui/QuickViews'
import { Chip } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Empty } from '@/shared/ui/Banner'
import { filterSummary } from '@/shared/lib/filterSummary'
import { cn } from '@/shared/lib/cn'
import type { ChipKind } from '@/data/types'
import { Kanban } from '@/shared/ui/Kanban'
import { useSession } from '@/domain/auth/SessionProvider'
import { stageTotals } from '@/domain/leads/leads.map'
import { usd } from '@/domain/clients/clients.map'
import type { MoveResult } from '@/shared/lib/kanban'
import { ReachLink } from '@/shared/editors/ReachLink'

export interface LeadRow {
  id: string
  company: string
  stage: string
  label: string
  kind: ChipKind
  location: string
  contact: string
  email: string | undefined
  phone: { text: string; href: string } | undefined
  owner: string
  next: string | null
  last: string
  idle: string
  lastSort: number
  tone: 'warn' | 'bad' | undefined
  flag: string | null
  deal: string | null
  value: string | null
  keys: string[]
  search: string
  onOpen: () => void
}

export interface LeadPill {
  key: string
  label: string
  count: number
  urgent?: boolean
}

const TONE = { warn: 'text-warning-strong', bad: 'text-destructive-strong' } as const

export interface LeadMoves {
  onMove: (r: LeadRow, to: string) => MoveResult | Promise<MoveResult>
  canMove?: (r: LeadRow, to: string) => string | null
}

function Board({ rows, stages, priced, moves }: { rows: LeadRow[]; stages: readonly (readonly [string, string])[]; priced: boolean; moves: LeadMoves }) {
  const { can } = useSession()
  const priceOn = priced && can('pricing')
  const totals = priceOn ? stageTotals(rows) : {}
  const label = (key: string) => stages.find(([k]) => k === key)?.[1] ?? key
  return (
    <Kanban
      fill={rows.length > 12}
      label="Leads by stage, scrolls sideways"
      columns={stages.map(([key, name]) => ({
        key,
        label: name,
        empty: `No leads are ${name.toLowerCase()}. Drag one here to move it.`,
        ...(totals[key] ? { total: usd(totals[key]) } : {}),
      }))}
      items={rows}
      idOf={(r) => r.id}
      columnOf={(r) => r.stage}
      nameOf={(r) => r.company}
      {...(moves.canMove ? { canMove: moves.canMove } : {})}
      onMove={moves.onMove}
      moved={(r, to) => ({ title: `${r.company} moved to ${label(to)}`, rec: r.company, ...(to === 'won' ? { text: 'Open the lead to create the client.', link: { label: 'Open lead', on: r.onOpen } } : {}) })}
      renderCard={(r) => (
        <>
          <LinkButton className="justify-start text-left font-bold" label={`Open the ${r.company} lead`} onClick={r.onOpen}>
            {r.company}
          </LinkButton>
          <span>{r.contact === '—' ? r.owner : `${r.contact} · ${r.owner}`}</span>
          <span className={cn(r.tone && TONE[r.tone])}>Last contact {r.idle}</span>
          {r.next && !r.flag ? <span>{r.next}</span> : null}
          {priceOn && r.deal ? <span className="font-mono tabular-nums">{r.deal}</span> : null}
          {r.flag ? (
            <span>
              <Chip kind="r">{r.flag}</Chip>
            </span>
          ) : null}
        </>
      )}
    />
  )
}

export function LeadsView({
  rows,
  pills,
  stages,
  pill,
  onPill,
  view,
  priced,
  moves,
}: {
  rows: LeadRow[]
  pills: LeadPill[]
  stages: readonly (readonly [string, string])[]
  pill: string
  onPill: (key: string) => void
  view: 'board' | 'list'
  priced: boolean
  moves: LeadMoves
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = useMemo(
    () => rows.filter((r) => (pill === 'all' || r.keys.includes(pill)) && (!q || r.search.toLowerCase().includes(q))),
    [rows, pill, q],
  )

  if (view === 'list') {
    const oneOwner = new Set(rows.map((r) => r.owner)).size < 2
    const table: DataRow[] = rows.map((r) => ({
      id: r.id,
      k: r.keys,
      onClick: r.onOpen,
      label: `Open the ${r.company} lead`,
      search: r.search,
      c: [
        { v: <b>{r.company}</b>, sort: r.company, s: oneOwner ? undefined : <span className="font-normal">{r.owner}</span> },
        {
          v: r.contact,
          s: (
            <>
              {r.email ? <span className="[.tf-cards_&]:hidden">{r.email}</span> : null}
              {r.phone ? (
                <span className="hidden [.tf-cards_&]:block">
                  <ReachLink href={r.phone.href} icon="phone" mono>
                    {r.phone.text}
                  </ReachLink>
                </span>
              ) : null}
            </>
          ),
        },
        { v: r.location, small: true },
        { v: r.label, chip: r.kind },
        r.last
          ? { v: <span className="tabular-nums">{r.last}</span>, sort: r.lastSort, s: <span className={r.tone ? TONE[r.tone] : undefined}>{r.idle}</span> }
          : { v: <span className={cn('tabular-nums', r.tone && TONE[r.tone])}>{r.idle}</span>, sort: r.lastSort },
        ...(priced ? [{ v: r.deal ?? '—', mono: true }] : []),
        { raw: r.flag ? <Chip kind="r">{r.flag}</Chip> : '—' },
      ],
    }))
    return (
      <DataTable
        fill={rows.length > 12}
        mobile="cards"
        noun="leads"
        min={priced ? 1060 : 960}
        search="Search company or contact"
        activePill={pill}
        onPill={onPill}
        query={query}
        onQuery={setQuery}
        pills={pills}
        cols={[
          { l: 'Company', w: 210, card: 'primary' },
          { l: 'Main contact', w: 210, hideBelow: 'md', card: 'secondary' },
          { l: 'Location', w: 130, hideBelow: 'lg', card: 'hide' },
          { l: 'Status', w: 130, card: 'secondary' },
          { l: 'Last contact', w: 150, card: 'secondary' },
          ...(priced ? [{ l: 'Deal value', w: 120, hideBelow: 'md', card: 'hide', num: true } as const] : []),
          { l: 'Follow-up', w: 110, card: 'secondary' },
        ]}
        rows={table}
        emptyText="No leads match this filter."
      />
    )
  }

  const filtered = pill !== 'all' || !!q
  const clear = () => {
    onPill('all')
    setQuery('')
  }
  return (
    <div className="tf-fill">
      <FilterBar
        search={{ label: 'Search company or contact', value: query, onChange: setQuery }}
        facets={<QuickViews views={pills} active={pill} onPick={onPill} />}
        summary={filterSummary(shown.length, rows.length, 'leads', pill === 'all' ? [] : [(pills.find((p) => p.key === pill)?.label ?? pill).toLowerCase()])}
        onClear={filtered ? clear : undefined}
      />
      {shown.length || !filtered ? <Board rows={shown} stages={stages} priced={priced} moves={moves} /> : <Empty>No leads match this filter.</Empty>}
    </div>
  )
}
