import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Pill, Press } from '@/shared/ui/Button'
import { WebLink } from '@/shared/ui/WebLink'
import { Combobox } from '@/shared/ui/Combobox'
import { LinkPill } from '@/shared/ui/LinkPill'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { useUi } from '@/shared/ui/UiProvider'
import { useSession } from '@/domain/auth/SessionProvider'
import { webHref, daysSince, fmtDT, TZ } from '@/shared/lib/format'
import { COUNTY_EDITOR, LINK_TYPE_EDITOR, countyName, useCoverage } from '@/domain/counties/counties'
import { refusal } from '@/domain/auth/permissions'
import { LSTATE, brokenLinks, lastCheckAge, linkGaps, linkStats } from '@/domain/counties/links'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { CountyForm } from '@/features/reference/counties/forms/CountyForm'
import { FixLink } from '@/shared/ui/FixLink'
import { LinkTypes, type LtView } from './LinkTypes'
import { countyKey, countyOptions } from './countyFacet'
import { everyText } from '@/domain/counties/linkCheckText'
import type { County } from '@/data/types'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { filterSummary } from '@/shared/lib/filterSummary'
import { FilterBar } from '@/shared/ui/FilterBar'

type Filter = 'all' | 'bad' | 'gap' | 'ok'

function Counties() {
  const navigate = useGo()
  const { openModal, closeModal, toast } = useUi()
  const { can, me } = useSession()
  const notBuilt = useNotBuilt()
  const { counties, linkTypes, check, server } = useCoverage()
  const checkedAge = lastCheckAge()
  const search = useSearch({ from: '/counties' })
  const [query, setQuery] = useState('')
  const [only, setOnly] = useState('')

  const FILTERS: Filter[] = ['all', 'bad', 'gap', 'ok']
  const filter: Filter = FILTERS.includes(search.f as Filter) ? (search.f as Filter) : 'all'
  const setFilter = (f: Filter) =>
    navigate({ to: '/counties', search: f === 'all' ? {} : { f }, replace: true })

  const isAdmin = can(COUNTY_EDITOR)
  const editsTypes = can(LINK_TYPE_EDITOR) && !server
  const readOnly = isAdmin ? null : refusal(me, COUNTY_EDITOR, 'Changing a county record')
  const linkOf = (c: County, k: string) => c.links[k] ?? { u: '', s: 'none' as const }

  const counts = useMemo(() => {
    return {
      all: counties.length,
      bad: counties.filter((c) => linkGaps(c).broken.length > 0).length,
      gap: counties.filter((c) => linkGaps(c).missing.length > 0).length,
      ok: counties.filter((c) => linkTypes.every((t) => linkOf(c, t.k).s === 'ok')).length,
    }
  }, [counties, linkTypes])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return counties.filter((c) => {
      const states = linkTypes.map((t) => linkOf(c, t.k).s)
      const passes =
        filter === 'all'
          ? true
          : filter === 'bad'
            ? linkGaps(c).broken.length > 0
            : filter === 'gap'
              ? linkGaps(c).missing.length > 0
              : states.every((s) => s === 'ok')
      if (!passes) return false
      if (only && countyKey(c) !== only) return false
      return !q || c.n.toLowerCase().includes(q) || c.st.toLowerCase().includes(q)
    })
  }, [counties, linkTypes, filter, query, only])

  const stats = linkStats()
  const bad = brokenLinks()

  const exportCounties = () =>
    downloadCSV(csvName('counties'), [
      ['County', 'State', 'Index from', ...linkTypes.flatMap((t) => [t.n, `${t.n} status`])],
      ...rows.map((c) => [
        c.n,
        c.st,
        c.idx ?? 'manual',
        ...linkTypes.flatMap((t) => [linkOf(c, t.k).u, LSTATE[linkOf(c, t.k).s][0]]),
      ]),
    ])

  const editCounty = (county: County | null) =>
    openModal({
      title: county ? `${countyName(county.n, county.st)}, ${county.st}` : 'Add a county',
      body: (
        <CountyForm
          county={county}
          onCancel={closeModal}
          onDone={() => {
            closeModal()
            toast(county ? { title: 'County saved', rec: `${county.n}, ${county.st}` } : { title: 'County added', rec: 'County coverage' })
          }}
        />
      ),
    })

  const fixLink = (county: County, k: string) => {
    const type = linkTypes.find((t) => t.k === k)
    if (!type) return
    openModal({
      title: `${type.n} link — ${county.n}, ${county.st}`,
      body: (
        <FixLink
          county={county}
          type={type}
          onCancel={closeModal}
          onDone={(spec) => {
            closeModal()
            toast(spec)
          }}
        />
      ),
    })
  }

  const manageTypes = (view: LtView = { at: 'list' }): void => {
    const named = view.at !== 'list' && view.k ? linkTypes.find((t) => t.k === view.k)?.n : null
    const title = view.at === 'edit' ? (named ? `Edit ${named}` : 'Add a link type') : 'Link types'

    openModal({
      title,
      body: <LinkTypes view={view} onView={manageTypes} onClose={closeModal} />,
    })
  }

  const PILLS: [Filter, string, number][] = [
    ['all', 'All', counts.all],
    ['bad', 'Broken links', counts.bad],
    ['gap', 'Missing links', counts.gap],
    ['ok', 'All working', counts.ok],
  ]

  return (
    <>
      <PageHead
        title="County coverage"
        sub="Your own county record — this workspace maintains it, and nobody else can see or change it."
        actions={
          <>
            {editsTypes ? (
              <Btn variant="outline" onClick={() => manageTypes()}>
                Link types
              </Btn>
            ) : null}
            <Btn variant="outline" onClick={() => navigate({ to: '/linkcheck' })}>
              Link monitor
            </Btn>
            {isAdmin ? (
              <>
                <Btn
                  variant="outline"
                  onClick={() => notBuilt('Importing a CSV', 'a file picker and a column mapper', exportCounties)}
                >
                  Import CSV
                </Btn>
                <Btn onClick={() => editCounty(null)}>＋ Add county</Btn>
              </>
            ) : null}
          </>
        }
      />

      {bad.length ? (
        <Banner
          tone="danger"
         
          title={`${bad.length} link${bad.length === 1 ? '' : 's'} stopped working`}
          action={
            <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/linkcheck' })}>
              See them
            </Btn>
          }
        >
          {[...new Set(bad.map((x) => x.c.n))].join(', ')}. Found by the check{' '}
          {checkedAge ?? 'not yet'}.
        </Banner>
      ) : null}

      <Kpis>
        <Kpi
          title="Counties on file"
          value={counties.length}
          detail="across every state we search"
          icon="›"
          hint="Show all counties"
          onClick={() => setFilter('all')}
        />
        <Kpi
          title="Links held"
          value={
            <>
              {stats.covered}
              <span className="text-muted-foreground text-base"> / {stats.total}</span>
            </>
          }
          detail={`${linkTypes.length} per county`}
          icon="›"
          hint="Counties with every link working"
          onClick={() => setFilter('ok')}
        />
        <Kpi
          title="Not working"
          value={stats.bad} valueTone={stats.bad ? 'bad' : 'ok'}
          tone={stats.bad ? 'bad' : undefined}
          detail={stats.bad ? 'needs attention' : 'all good'}
          icon="›"
          hint="Filter to broken links"
          onClick={() => setFilter('bad')}
        />
        <Kpi
          title="Missing"
          value={stats.by.none} valueTone={stats.by.none ? 'warn' : undefined}
          tone={stats.by.none ? 'warn' : undefined}
          detail="no address on file"
          icon="›"
          hint="Filter to missing links"
          onClick={() => setFilter('gap')}
        />
      </Kpis>

      <FilterBar
        className="mt-4"
        label="Which counties"
        search={{ label: 'Search county or state', value: query, onChange: setQuery }}
        summary={filterSummary(rows.length, counties.length, 'counties', [
          ...(filter === 'all' ? [] : [`in “${PILLS.find(([k]) => k === filter)?.[1] ?? filter}”`]),
          ...(only ? [`in ${only.split('|').reverse().join(', ')}`] : []),
          ...(query.trim() ? [`matching “${query.trim()}”`] : []),
        ])}
        onClear={filter !== 'all' || only || query.trim() ? () => { setFilter('all'); setOnly(''); setQuery('') } : undefined}
        facets={<>
        <Combobox facet search label="County" options={countyOptions(counties)} value={only} onChange={setOnly} />
        {PILLS.map(([k, label, n]) => (
          <Pill key={k} urgent={k === 'bad' && !!n} on={filter === k} count={n} onClick={() => setFilter(k)}>
            {label}
          </Pill>
        ))}
      </>} />

      <DataTable
        noun="counties"
        min={1000}
        cols={[
          { l: 'County', w: 150, f: 0 },
          { l: 'State', w: 70, f: 0 },
          { l: 'Index from', w: 120, f: 0 },
          ...linkTypes.map((t) => ({ l: t.n, w: 120 })),
          { l: '', w: 100, f: 0 },
        ]}
        rows={rows.map((c) => ({
          id: `${c.st}-${c.n}`,
          c: [
            { v: <b>{c.n}</b>, sort: c.n },
            { v: c.st, mono: true },
            { v: c.idx ?? <span className="text-warning-strong">manual</span>, mono: true, sort: c.idx ?? 'manual' },
            ...linkTypes.map((t) => {
              const l = linkOf(c, t.k)
              const status = (
                <>
                  <LinkPill status={l.s} />
                  {l.since ? <div className="tf-cell-sub text-destructive-strong">{daysSince(l.since)}d</div> : null}
                  {l.at ? (
                    <div className="tf-cell-sub text-2xs">
                      {fmtDT(l.at)} {TZ}
                      {l.ms !== undefined ? ` · ${l.ms} ms` : ''}
                    </div>
                  ) : null}
                  {l.err ? <div className="tf-cell-sub text-destructive-strong text-2xs">{l.err}</div> : null}
                </>
              )
              return {
                sort: LSTATE[l.s][0],
                raw: (
                  <>
                    {isAdmin ? (
                      <Press
                        className="text-left"
                        style={{ font: 'inherit' }}
                        title={l.err || l.u || 'no link on file'}
                        label={`${LSTATE[l.s][0]} — ${t.n} for ${c.n}`}
                        onClick={() => fixLink(c, t.k)}
                      >
                        {status}
                      </Press>
                    ) : (
                      status
                    )}
                    {webHref(l.u) ? (
                      <div className="tf-cell-sub mt-1.5">
                        <WebLink address={l.u} about={`${t.n} for ${c.n}`}>
                          Open
                        </WebLink>
                      </div>
                    ) : null}
                  </>
                ),
              }
            }),
            {
              raw: isAdmin ? (
                <Btn variant="outline" size="sm" aria-label={`Edit ${c.n}, ${c.st}`} onClick={() => editCounty(c)}>
                  Edit
                </Btn>
              ) : null,
            },
          ],
        }))}
        emptyText={
          query.trim()
            ? `No county matches “${query.trim()}” under this filter. Check the spelling, or show every county.`
            : filter !== 'all'
              ? 'No counties match this filter. Show every county to see the rest.'
              : isAdmin
                ? 'No counties on file yet. Add the first county your searchers work in.'
                : 'No counties on file yet. An admin adds the counties your searchers work in.'
        }
        emptyAction={
          filter !== 'all' || query.trim() || only ? (
            <Btn
              size="sm"
              onClick={() => {
                setFilter('all')
                setQuery('')
                setOnly('')
              }}
            >
              Show every county
            </Btn>
          ) : isAdmin ? (
            <Btn size="sm" onClick={() => editCounty(null)}>
              ＋ Add the first county
            </Btn>
          ) : undefined
        }
      />

      <Note top={12}>
        {isAdmin ? 'Click any status to see the address and fix it. ' : ''}All {linkTypes.length} types are checked
        automatically every {everyText(check.every)}
        {editsTypes ? (
          <>
            {' — '}
            <Press className="text-primary font-semibold" onClick={() => manageTypes()}>
              add another type
            </Press>{' '}
            and every county gets a slot for it
          </>
        ) : null}
        .{readOnly ? ` ${readOnly}` : ''}
      </Note>
    </>
  )
}

export default function CountiesRoute() {
  return (
    <ErrorBoundary what="County coverage">
      <Counties />
    </ErrorBoundary>
  )
}
