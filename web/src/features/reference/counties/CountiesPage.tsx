import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Pill, Press } from '@/shared/ui/Button'
import { WebLink } from '@/shared/ui/WebLink'
import { Combobox } from '@/shared/ui/Combobox'
import { LinkPill } from '@/shared/ui/LinkPill'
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
import { RowActions } from '@/shared/ui/RowActions'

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
  const badCounties = [...new Set(bad.map((x) => x.c.n))]
  const hidePhone = 'max-[639px]:hidden'
  const more = [
    ...(editsTypes ? [{ label: 'Link types', onSelect: () => manageTypes() }] : []),
    { label: 'Link monitor', onSelect: () => navigate({ to: '/linkcheck' }) },
    ...(isAdmin ? [{ label: 'Import CSV', onSelect: () => notBuilt('Importing a CSV', 'a file picker and a column mapper', exportCounties) }] : []),
  ]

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
    ['bad', 'With broken links', counts.bad],
    ['gap', 'With missing links', counts.gap],
    ['ok', 'All working', counts.ok],
  ]

  return (
    <>
      <PageHead
        title="County coverage"
        actions={
          <>
            {editsTypes ? (
              <Btn variant="outline" className={hidePhone} onClick={() => manageTypes()}>
                Link types
              </Btn>
            ) : null}
            <Btn variant="outline" className={hidePhone} onClick={() => navigate({ to: '/linkcheck' })}>
              Link monitor
            </Btn>
            {isAdmin ? (
              <>
                <Btn
                  variant="outline"
                  className={hidePhone}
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
          title={`${bad.length} link${bad.length === 1 ? '' : 's'} stopped working in ${badCounties.length} count${badCounties.length === 1 ? 'y' : 'ies'}`}
          action={
            <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/linkcheck' })}>
              See them
            </Btn>
          }
        >
          {badCounties.join(', ')}. Found by the check{' '}
          {checkedAge ?? 'not yet'}.
        </Banner>
      ) : null}

      <FilterBar
        className="mt-4"
        label="Which counties"
        compact
        more={<RowActions name="counties" actions={more} />}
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
        min={880}
        mobile="cards"
        cols={[
          { l: 'County', w: 150, f: 0, card: 'primary' },
          { l: 'State', w: 70, f: 0, card: 'secondary' },
          { l: 'Index from', w: 120, f: 0, hideBelow: 'xl', card: 'hide' },
          ...linkTypes.map((t) => ({ l: t.n, w: 120, card: 'secondary' as const })),
          ...(isAdmin ? [{ l: '', w: 100, f: 0, pin: 'end' as const }] : []),
        ]}
        rows={rows.map((c) => ({
          id: `${c.st}-${c.n}`,
          c: [
            { v: <b>{c.n}</b>, sort: c.n },
            { v: c.st, mono: true },
            { v: c.idx ?? <span className="text-warning-strong">manual</span>, mono: true, sort: c.idx ?? 'manual' },
            ...linkTypes.map((t) => {
              const l = linkOf(c, t.k)
              const href = webHref(l.u)
              const about = `${LSTATE[l.s][0]}: ${t.n} for ${c.n}`
              const tip = [l.u || 'no link on file', l.at ? `checked ${fmtDT(l.at)} ${TZ}${l.ms !== undefined ? `, ${l.ms} ms` : ''}` : '']
                .filter(Boolean)
                .join(' · ')
              const cause = l.s !== 'ok' && (l.err || l.since) ? [l.err, l.since ? `${daysSince(l.since)}d` : ''].filter(Boolean).join(' · ') : ''
              return {
                sort: LSTATE[l.s][0],
                raw: (
                  <>
                    {isAdmin ? (
                      <Press className="text-left" style={{ font: 'inherit' }} title={tip} label={`${about}. Open to see the address and fix it`} onClick={() => fixLink(c, t.k)}>
                        <LinkPill status={l.s} />
                      </Press>
                    ) : (
                      <span className="inline-flex flex-wrap items-center gap-x-2" title={tip}>
                        <LinkPill status={l.s} />
                        {href ? (
                          <span className="text-13">
                            <WebLink address={l.u} about={`${t.n} for ${c.n}`}>
                              Open
                            </WebLink>
                          </span>
                        ) : null}
                      </span>
                    )}
                    {cause ? <div className="tf-cell-sub text-destructive-strong wrap-anywhere">{cause}</div> : null}
                  </>
                ),
              }
            }),
            ...(isAdmin
              ? [
                  {
                    raw: (
                      <Btn variant="outline" size="sm" aria-label={`Edit ${c.n}, ${c.st}`} onClick={() => editCounty(c)}>
                        Edit
                      </Btn>
                    ),
                  },
                ]
              : []),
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
        {stats.covered} of {stats.total} links are on file.{' '}
        {isAdmin ? 'Select any status to see the address, open it or fix it. ' : 'Select a status to open the county’s site. '}All {linkTypes.length} types are checked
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
