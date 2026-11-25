import { useEffect, useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { US_STATES } from '@/data/catalog'
import type { County } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { COUNTY_EDITOR, LINK_TYPE_EDITOR, countyId, countyName, linkCheckRefusal, useCoverage } from '@/domain/counties/counties'
import { everyText } from '@/domain/counties/linkCheckText'
import { LSTATE, lastCheckAge } from '@/domain/counties/links'
import { useCoverageWrites } from '@/domain/counties/useCoverageServer'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { useGo } from '@/shared/hooks/useGo'
import { useRulesLink } from '@/shared/hooks/useRulesLink'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { DataTable } from '@/shared/ui/DataTable'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { LinkPill } from '@/shared/ui/LinkPill'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { WebLink } from '@/shared/ui/WebLink'
import { CountyPeek } from './CountyPeek'
import { checkLine, openByCounty, viewsIn, viewsOf, type CountyView } from './counties'
import { countyKey } from './countyFacet'
import { CountyForm } from './forms/CountyForm'

const DEMO_CHECK = 'The demo cannot reach county sites. Open a link to check it yourself.'
const NONE: Record<CountyView, string> = {
  all: 'No county matches.',
  mine: 'None of your open orders is in a county on file.',
  bad: 'No county has a broken link.',
  gap: 'No county is missing a link.',
}

function Counties() {
  const go = useGo()
  const { openModal, closeModal, toast } = useUi()
  const { can, me } = useSession()
  const { counties, linkTypes, check, server, manage } = useCoverage()
  const writes = useCoverageWrites()
  const search = useSearch({ from: '/counties' })
  const [query, setQuery] = useState('')
  const [state, setState] = useState('')
  const [fault, refuse] = useRefusal()

  const lead = can('all')
  const mayEdit = server ? manage : can(COUNTY_EDITOR)
  const rules = useRulesLink('counties', server ? manage : can(COUNTY_EDITOR) || can(LINK_TYPE_EDITOR))
  const mayCheck = !linkCheckRefusal(me)
  const feed = useOrdersList(useMemo(() => viewQuery(lead ? 'open' : 'mine-now', { limit: 1, counts: true }), [lead]), { queue: false, grows: false, filtered: false })
  const ordersUnread = feed.failed && !feed.counts
  const open = useMemo(() => openByCounty(feed.counts?.county ?? {}), [feed.counts])
  const views = viewsOf(counties, open, lead)
  const view: CountyView = views.find((v) => v.key === search.f)?.key ?? 'all'
  const setView = (f: string) => go({ to: '/counties', search: f === 'all' ? {} : { f }, replace: true })
  const peek = (c: string | undefined) => go({ to: '/counties', search: (prev: { f?: string }) => ({ ...(prev.f ? { f: prev.f } : {}), ...(c ? { c } : {}) }), replace: true })

  const trouble = (c: County) => Number(Object.values(c.links).some((l) => l.s !== 'ok')) + Number(linkTypes.some((t) => !c.links[t.k]?.u))
  const shown = (state ? counties.filter((c) => c.st === state) : counties).slice().sort((a, b) => trouble(b) - trouble(a))
  const peeked = search.c ? counties.find((c) => countyId(c) === search.c) : undefined
  const unknown = !!search.c && !peeked
  useEffect(() => {
    if (unknown) go({ to: '/counties', search: (prev: { f?: string }) => (prev.f ? { f: prev.f } : {}), replace: true })
  }, [unknown, go])
  const linkOf = (c: County, k: string) => c.links[k] ?? { u: '', s: 'none' as const }

  const exportCounties = () =>
    downloadCSV(csvName('counties'), [
      ['County', 'State', 'Index from', ...linkTypes.flatMap((t) => [t.n, `${t.n} status`])],
      ...shown.map((c) => [c.n, c.st, c.idx ?? 'manual', ...linkTypes.flatMap((t) => [linkOf(c, t.k).u, LSTATE[linkOf(c, t.k).s][0]])]),
    ])

  const addCounty = () =>
    openModal({
      title: 'Add a county',
      body: (
        <CountyForm
          county={null}
          onCancel={closeModal}
          onDone={() => {
            closeModal()
            toast({ title: 'County added', rec: 'Counties' })
          }}
        />
      ),
    })

  const checkNow = () =>
    server ? void writes.runCheck().then((failed) => {
      if (refuse(failed)) toast({ tone: 'info', title: 'Check started', rec: 'Counties', text: 'Results appear here in a few seconds.' })
    }) : toast({ tone: 'info', title: 'Links not checked', rec: 'Counties', text: DEMO_CHECK })

  const more = [
    ...(mayEdit ? [{ label: 'Add county', onSelect: addCounty }] : []),
    ...(mayEdit
      ? [
          {
            label: 'Export',
            onSelect: () => {
              const out = exportCounties()
              toast({ title: 'Counties exported', rec: out.name, text: `${out.rows.length - 1} rows.` })
            },
          },
        ]
      : []),
    ...rules,
  ]

  const states = [...new Set(counties.map((c) => c.st))].sort()

  return (
    <>
      <PageHead
        band
        title="Counties"
        sub={checkLine(server ? 'night' : everyText(check.every), lastCheckAge() ?? '')}
        more={more}
        actions={
          mayCheck ? (
            <Btn onClick={checkNow}>
              Check links now
            </Btn>
          ) : undefined
        }
      />

      <Fault text={fault} />
      {ordersUnread ? <Note bottom={12}>The orders could not be read from the server, so the open orders of each county are left out.</Note> : null}

      <DataTable
        fill
        noun="counties"
        mobile="cards"
        paged={false}
        pills={views}
        activePill={view}
        onPill={setView}
        search="Search counties"
        query={query}
        onQuery={setQuery}
        facets={states.length > 1 ? <Combobox facet label="State" options={states.map((st) => [st, US_STATES[st] ?? st] as const)} value={state} onChange={setState} /> : undefined}
        parts={state ? [`in ${US_STATES[state] ?? state}`] : []}
        onClear={state ? () => setState('') : undefined}
        cols={[
          { l: 'County', w: 140, card: 'primary' },
          ...linkTypes.map((t) => ({ l: t.n, w: 150, card: 'secondary' as const })),
          { l: 'Index from', w: 96, card: 'hide' },
          ...(ordersUnread ? [] : [{ l: lead ? 'Open orders' : 'My orders', w: 96, num: true, card: 'hide' as const }]),
        ]}
        rows={shown.map((c) => ({
          id: countyId(c),
          k: viewsIn(c, open),
          label: `${countyName(c.n, c.st)}, ${c.st}`,
          search: `${c.st} ${c.n}`,
          onClick: () => peek(countyId(c)),
          c: [
            { v: countyName(c.n, c.st), s: US_STATES[c.st] ?? c.st, sort: c.n },
            ...linkTypes.map((t) => {
              const l = linkOf(c, t.k)
              return {
                sort: LSTATE[l.s][0],
                raw:
                  l.s === 'ok' ? (
                    <WebLink row address={l.u} about={`${t.n} for ${c.n}, working`}>
                      Open
                    </WebLink>
                  ) : (
                    <LinkPill status={l.s} />
                  ),
              }
            }),
            { v: c.idx ? String(c.idx) : 'By hand', sort: c.idx ?? 0 },
            ...(ordersUnread ? [] : [{ v: open.get(countyKey(c)) ?? 0, sort: open.get(countyKey(c)) ?? 0 }]),
          ],
        }))}
        emptyText={
          counties.length === 0
            ? mayEdit
              ? 'No counties on file yet. Add the first county your searchers work in.'
              : 'No counties on file yet. An admin adds the counties your searchers work in.'
            : NONE[query.trim() || state ? 'all' : view]
        }
        emptyAction={
          counties.length === 0 && mayEdit ? (
            <Btn size="sm" onClick={addCounty}>
              ＋ Add the first county
            </Btn>
          ) : undefined
        }
      />

      <CountyPeek county={peeked} onClose={() => peek(undefined)} />
    </>
  )
}

export default function CountiesRoute() {
  return (
    <ErrorBoundary what="Counties">
      <Counties />
    </ErrorBoundary>
  )
}
