import { lazy, Suspense } from 'react'
import { useSearch } from '@tanstack/react-router'
import type { WireGiven } from '@/domain/assignment/giveOut.api'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { iso, parseIso, TZ2 } from '@/shared/lib/format'
import { dayLabel } from '@/shared/lib/ist'
import { Anchor } from '@/shared/ui/Anchor'
import { AssignTree } from '@/shared/ui/AssignTree'
import { Empty } from '@/shared/ui/Banner'
import { Btn, IconButton, Pill } from '@/shared/ui/Button'
import { Card, CardBody } from '@/shared/ui/Card'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Fault } from '@/shared/ui/Fault'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Icon } from '@/shared/ui/Icon'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { useUi } from '@/shared/ui/UiProvider'
import { flowTitle } from './flowTitle'
import { givenTree, showLabel, SHOWS, type Show } from './server/given'
import { useGivenReassign } from './useGivenReassign'

const AssignFlow = lazy(() => import('./server/AssignFlow').then((m) => ({ default: m.AssignFlow })))

const GivenFlow = lazy(() => import('./GivenFlow').then((m) => ({ default: m.GivenFlow })))

const FlowZoom = lazy(() => import('./FlowZoom').then((m) => ({ default: m.FlowZoom })))

type Search = { day?: string; open?: string; q?: string; show?: string }

export interface GivenViewProps {
  data: WireGiven
  day: string
  today: string
  loading: boolean
  error: string | null
  min?: string | undefined
  max?: string | undefined
  nobody: number
  mayGive: boolean
  waiting: number
  server?: boolean
}

export function GivenView({ data, day, today, loading, error, min, max, nobody, mayGive, waiting, server = false }: GivenViewProps) {
  const search: Search = useSearch({ from: '/team' })
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const { openModal } = useUi()
  const reassign = useGivenReassign(server)
  const set = (next: Search) => navigate({ to: '/team', search: (was: Search) => ({ ...was, ...next }), replace: true })
  const go = (tab: string) => navigate({ to: '/team', search: { tab } })
  const show: Show = SHOWS.find(([k]) => k === search.show)?.[0] ?? 'all'
  const q = search.q ?? ''
  const tree = givenTree(data, q, show)
  const filtered = !!q.trim() || show !== 'all'
  const toggled = new Set((search.open ?? '').split(',').filter(Boolean))
  const toggle = (key: string) => {
    const next = new Set(toggled)
    if (!next.delete(key)) next.add(key)
    set({ open: [...next].join(',') })
  }
  const filter = (next: Search) => set({ ...next, open: '' })
  const enlarge = () => {
    const title = reference ? flowTitle(day, today) : `Given out on ${dayLabel(day)}`
    openModal({
      title,
      size: 'lg',
      description: 'Drag to move. Scroll, pinch or use the buttons to zoom.',
      body: (
        <Suspense fallback={<SkeletonLines lines={8} />}>
          <FlowZoom rows={tree.flow} reference={reference} label={title} />
        </Suspense>
      ),
    })
  }
  const allOpen = !filtered && tree.personKeys.every((k) => toggled.has(k))
  const nobodyRow = nobody ? (
    <li className="flex flex-wrap items-center gap-x-4 py-1">
      <h3 className="font-semibold">
        <Anchor href="/team?tab=place" go={() => go('place')} className="text-primary underline">
          Nobody on it
        </Anchor>
      </h3>
      <span className="text-13">{nobody === 1 ? '1 order can start with nobody on it' : `${nobody} orders can start with nobody on them`}</span>
    </li>
  ) : null
  return (
    <Card>
      <CardBody>
        <FilterBar
          label="Given out filters"
          search={{ label: 'Find a person, order or client', value: q, onChange: (v) => filter({ q: v }) }}
          facets={
            <>
              <DatePicker label="Day" zone={TZ2} value={parseIso(day)} {...(min ? { min: parseIso(min) } : {})} {...(max ? { max: parseIso(max) } : {})} onChange={(d) => d && set({ day: iso(d), open: '' })} />
              {SHOWS.map(([k, label]) => (
                <Pill key={k} on={show === k} count={k === 'all' ? undefined : tree.counts[k]} onClick={() => filter({ show: k === 'all' ? '' : k })}>
                  {showLabel(k, label, day, today)}
                </Pill>
              ))}
            </>
          }
          view={
            filtered || !tree.personKeys.length ? undefined : (
              <Btn variant="outline" size="sm" onClick={() => set({ open: allOpen ? '' : tree.personKeys.join(',') })}>
                {allOpen ? 'Close all' : 'Open all'}
              </Btn>
            )
          }
          onClear={filtered ? () => filter({ q: '', show: '' }) : undefined}
        />
        <p className="mb-3 text-13 text-ink2" aria-live="polite">
          {loading || !data.rows.length ? '' : tree.summary}
        </p>
        {loading ? (
          <SkeletonLines lines={6} />
        ) : error !== null ? (
          <Fault text={error} />
        ) : !data.rows.length ? (
          <>
            <Empty
              title={`Nothing is planned for ${dayLabel(day)}.`}
              action={
                mayGive && waiting ? (
                  <Btn variant="outline" onClick={() => go('give')}>
                    Open To give out
                  </Btn>
                ) : undefined
              }
            >
              Pick another day, or check To give out for orders still waiting.
            </Empty>
            {nobodyRow ? <ul className="mt-3 grid gap-1">{nobodyRow}</ul> : null}
          </>
        ) : !tree.stages.length ? (
          <Empty
            title="No one matches."
            action={
              <Btn variant="outline" onClick={() => filter({ q: '', show: '' })}>
                Clear filters
              </Btn>
            }
          >
            Try another name, order number or client.
          </Empty>
        ) : (
          <>
            {reference ? (
              <Suspense fallback={<div aria-hidden="true" className="mb-4 h-72 rounded-card border border-border" />}>
                <GivenFlow rows={tree.flow} day={day} today={today} onEnlarge={enlarge} />
              </Suspense>
            ) : (
              <div className="relative mb-3 flex justify-end sm:mb-0 sm:block">
                <Suspense fallback={<div aria-hidden="true" className="mb-3 hidden h-56 sm:block" />}>
                  <AssignFlow rows={tree.flow} />
                </Suspense>
                <IconButton size="icon" label="Enlarge chart" className="sm:absolute sm:top-0 sm:right-0" onClick={enlarge}>
                  <Icon name="expand" size={20} />
                </IconButton>
              </div>
            )}
            <AssignTree
              label={`Who was given what on ${dayLabel(day)}`}
              stages={tree.stages}
              people={tree.people}
              toggled={toggled}
              onToggle={toggle}
              peopleOpen={filtered}
              last={nobodyRow}
              reassign={reassign}
            />
          </>
        )}
      </CardBody>
    </Card>
  )
}
