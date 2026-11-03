import { useMemo, useState } from 'react'
import type { ChipKind } from '@/data/types'
import { LinkButton, Pill } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Empty } from '@/shared/ui/Banner'
import { filterSummary } from '@/shared/lib/filterSummary'
import { cn } from '@/shared/lib/cn'

export interface LeadRow {
  id: string
  company: string
  stage: string
  label: string
  kind: ChipKind
  location: string
  contact: string
  email: string | undefined
  sub: string
  last: string
  idle: string
  lastSort: number
  tone: 'warn' | 'bad' | undefined
  flag: string | null
  deal: string | null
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

function Board({ rows, stages, priced }: { rows: LeadRow[]; stages: readonly (readonly [string, string])[]; priced: boolean }) {
  return (
    <div className="tf-board" role="region" aria-label="Leads by stage, scrolls sideways" tabIndex={0}>
      {stages.map(([key, label]) => {
        const mine = rows.filter((r) => r.stage === key)
        return (
          <section className="tf-board__col" key={key} aria-label={`${label}, ${mine.length}`}>
            <h2 className="tf-board__head text-13">
              {label}
              <span className="font-mono tabular-nums">{mine.length}</span>
            </h2>
            {mine.map((r) => (
              <article className="tf-board__card" key={r.id}>
                <LinkButton className="justify-start text-left font-bold" label={`Open the ${r.company} lead`} onClick={r.onOpen}>
                  {r.company}
                </LinkButton>
                <span className="text-muted-foreground">{r.sub}</span>
                <span className={cn('font-mono tabular-nums', r.tone && TONE[r.tone])}>{r.idle}</span>
                {priced && r.deal ? <span className="font-mono tabular-nums">{r.deal}</span> : null}
                {r.flag ? (
                  <span>
                    <Chip kind="r">{r.flag}</Chip>
                  </span>
                ) : null}
              </article>
            ))}
            {mine.length ? null : <span className="text-muted-foreground text-13">None</span>}
          </section>
        )
      })}
    </div>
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
}: {
  rows: LeadRow[]
  pills: LeadPill[]
  stages: readonly (readonly [string, string])[]
  pill: string
  onPill: (key: string) => void
  view: 'board' | 'list'
  priced: boolean
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = useMemo(
    () => rows.filter((r) => (pill === 'all' || r.keys.includes(pill)) && (!q || r.search.toLowerCase().includes(q))),
    [rows, pill, q],
  )

  if (view === 'list') {
    const table: DataRow[] = rows.map((r) => ({
      id: r.id,
      k: r.keys,
      onClick: r.onOpen,
      label: `Open the ${r.company} lead`,
      search: r.search,
      c: [
        { v: <b>{r.company}</b>, sort: r.company, s: r.sub },
        { v: r.contact, s: r.email },
        { v: r.location, small: true },
        { v: r.label, chip: r.kind },
        r.last
          ? { v: r.last, sort: r.lastSort, mono: true, s: <span className={r.tone ? TONE[r.tone] : undefined}>{r.idle}</span> }
          : { v: <span className={r.tone ? TONE[r.tone] : undefined}>{r.idle}</span>, sort: r.lastSort, mono: true },
        ...(priced ? [{ v: r.deal ?? '—', mono: true }] : []),
        { raw: r.flag ? <Chip kind="r">{r.flag}</Chip> : '—' },
      ],
    }))
    return (
      <DataTable
        noun="leads"
        min={priced ? 1060 : 960}
        search="Search company or contact"
        activePill={pill}
        onPill={onPill}
        query={query}
        onQuery={setQuery}
        pills={pills}
        cols={[
          { l: 'Company', w: 210 },
          { l: 'Main contact', w: 210 },
          { l: 'Location', w: 130 },
          { l: 'Status', w: 130 },
          { l: 'Last contact', w: 150 },
          ...(priced ? [{ l: 'Deal value', w: 120 }] : []),
          { l: 'Follow up', w: 110 },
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
    <>
      <FilterBar
        search={{ label: 'Search company or contact', value: query, onChange: setQuery }}
        facets={pills.map((p) => (
          <Pill key={p.key} urgent={!!p.urgent} on={p.key === pill} count={p.count} onClick={() => onPill(p.key)}>
            {p.label}
          </Pill>
        ))}
        summary={filterSummary(shown.length, rows.length, 'leads', pill === 'all' ? [] : [(pills.find((p) => p.key === pill)?.label ?? pill).toLowerCase()])}
        onClear={filtered ? clear : undefined}
      />
      {shown.length ? <Board rows={shown} stages={stages} priced={priced} /> : <Empty>No leads match this filter.</Empty>}
    </>
  )
}
