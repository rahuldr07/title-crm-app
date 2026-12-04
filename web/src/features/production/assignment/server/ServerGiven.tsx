import { useSearch } from '@tanstack/react-router'
import { useGiven, useMayGiveOut, useServerCapacity, useWaiting } from '@/domain/assignment/useAssignmentServer'
import { useServerNobody } from '@/domain/assignment/useServerNobody'
import { useGo } from '@/shared/hooks/useGo'
import { wallNow } from '@/shared/lib/clock'
import { iso, parseIso, TZ2 } from '@/shared/lib/format'
import { dayLabel, istDay } from '@/shared/lib/ist'
import { Anchor } from '@/shared/ui/Anchor'
import { AssignTree } from '@/shared/ui/AssignTree'
import { Empty } from '@/shared/ui/Banner'
import { Btn, Pill } from '@/shared/ui/Button'
import { Card, CardBody } from '@/shared/ui/Card'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Fault } from '@/shared/ui/Fault'
import { FilterBar } from '@/shared/ui/FilterBar'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { AssignFlow } from './AssignFlow'
import { givenTree, showLabel, SHOWS, type Show } from './given'

type Search = { day?: string; open?: string; q?: string; show?: string }

export function ServerGiven() {
  const search: Search = useSearch({ from: '/team' })
  const navigate = useGo()
  const capacity = useServerCapacity()
  const day = search.day ?? capacity.data?.day ?? (capacity.isError ? istDay(wallNow()) : undefined)
  const given = useGiven(day)
  const nobody = useServerNobody().data?.orders ?? 0
  const waiting = useWaiting().data?.total ?? 0
  const mayGive = useMayGiveOut()
  const set = (next: Search) => navigate({ to: '/team', search: (was: Search) => ({ ...was, ...next }), replace: true })
  const go = (tab: string) => navigate({ to: '/team', search: { tab } })
  if (!day) return <SkeletonLines lines={6} />
  const data = given.data ?? { day, rows: [], people: [] }
  const loading = given.isPending || given.isPlaceholderData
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
  const allOpen = !filtered && tree.personKeys.every((k) => toggled.has(k))
  const nobodyRow =
    nobody && day === capacity.data?.day ? (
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
              <DatePicker label="Day" zone={TZ2} value={parseIso(day)} {...(capacity.data ? { min: parseIso(capacity.data.day) } : {})} onChange={(d) => d && set({ day: iso(d), open: '' })} />
              {SHOWS.map(([k, label]) => (
                <Pill key={k} on={show === k} count={k === 'all' ? undefined : tree.counts[k]} onClick={() => filter({ show: k === 'all' ? '' : k })}>
                  {showLabel(k, label, day)}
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
        ) : given.isError ? (
          <Fault text={given.error.message} />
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
            <AssignFlow rows={tree.flow} />
            <AssignTree
              label={`Who was given what on ${dayLabel(day)}`}
              stages={tree.stages}
              people={tree.people}
              toggled={toggled}
              onToggle={toggle}
              peopleOpen={filtered}
              last={nobodyRow}
            />
          </>
        )}
      </CardBody>
    </Card>
  )
}
