import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Banner } from '@/shared/ui/Banner'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn, Pill } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { useUi } from '@/shared/ui/UiProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { hm, shiftOf } from '@/domain/attendance/workingDay'
import { whoName } from '@/domain/people/roster'
import type { Person } from '@/data/types'
import { DataTable } from '@/shared/ui/DataTable'
import { lateByPerson } from '@/features/hrms/attendance/attendance'
import { fmtDate } from '@/shared/lib/format'
import { Inline } from '@/shared/ui/Layout'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Seg } from '@/shared/ui/Seg'
import { Held } from '@/shared/ui/Held'
import { useState } from 'react'
import { Select } from '@/shared/ui/Controls'
import { inBar } from '@/shared/ui/style'
import { useStageName } from '@/domain/company/naming'
import { useVariant } from '@/shared/lib/appearance'

const REPEAT_AT = 3

export function LateTab({
  list,
  today,
  filter,
  onFilter,
  openPerson,
}: {
  list: Person[]
  today: Date
  filter: string
  onFilter: (f: string) => void
  openPerson: (id: string) => void
}) {
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const clock = useTimeclock()
  const reference = useVariant() === 'reference'
  const [part, setPart] = useState<'people' | 'punches'>('punches')
  const stageName = useStageName()
  const [touched, setTouched] = useState<string[]>([])
  const [order, setOrder] = useState<'date' | 'name' | 'team'>('date')
  const showPeople = part === 'people'
  const showPunches = part === 'punches'

  const open = clock.late.filter((x) => !x.waived)
  const waived = clock.late.filter((x) => x.waived)
  const thisMonth = open.filter((x) => x.d.getMonth() === today.getMonth())
  const minsLost = open.reduce((a, x) => a + x.mins, 0)

  const byPerson = lateByPerson(list, open)

  const repeat = byPerson.filter((x) => x.n >= REPEAT_AT)
  const pickFilter = (f: string) => {
    setTouched([])
    onFilter(f)
  }
  const keep = (x: { id: string }) => touched.includes(x.id)
  const pick = (x: (typeof open)[number]) =>
    filter === 'repeat' ? repeat.some((r) => r.p.id === x.who) : filter === 'unexplained' ? !x.why : filter !== 'waived'
  const rows = clock.late.filter((x) => (filter === 'waived' ? x.waived : !x.waived && pick(x)) || keep(x))

  const teamOf = (id: string) => stageName(list.find((p) => p.id === id)?.dep[0] ?? '')
  const sorted = [...rows].sort((a, b) =>
    order === 'name' ? whoName(a.who).localeCompare(whoName(b.who)) || +b.d - +a.d : order === 'team' ? teamOf(a.who).localeCompare(teamOf(b.who)) || whoName(a.who).localeCompare(whoName(b.who)) : +b.d - +a.d,
  )

  const filters: [string, string, number][] = [
    ['all', 'All', open.length],
    ['repeat', 'Repeats', open.filter((x) => repeat.some((r) => r.p.id === x.who)).length],
    ['unexplained', 'No reason given', open.filter((x) => !x.why).length],
    ['waived', 'Waived', waived.length],
  ]

  return (
    <>
      <Kpis>
        <Kpi title="People affected" value={byPerson.length} detail={`of ${list.length} on the team · ${thisMonth.length} late this month`} />
        <Kpi title="Time lost" value={hm(minsLost)} detail="against shift starts" />
      </Kpis>

      {repeat.length ? (
        <Banner
          top={16}
          tone="warning"
          title={`${repeat.length} ${repeat.length === 1 ? 'person is' : 'people are'} late ${REPEAT_AT} or more times, often enough to be a pattern`}
          action={
            <Btn variant={reference ? 'primary' : 'outline'} size="sm" onClick={() => {
              setPart('punches')
              pickFilter('repeat')
            }}>
              Show them
            </Btn>
          }
        >
          Ask, and move them to a shift that fits.
        </Banner>
      ) : null}

      <Seg
        label="Show"
        value={part}
        onChange={setPart}
        style={{ marginTop: 16 }}
        options={[['punches', 'Every late punch', rows.length], ['people', 'Person by person', byPerson.length]]}
      />
      <Fault text={fault} />
      {showPeople ? (
      <>
      <DataTable
        noun="people"
        min={880}
        mobile="cards"
        cols={[
          { l: 'Name', w: reference ? 180 : 200, f: 0, card: 'primary' },
          { l: 'Shift (IST)', w: 130, f: 0 },
          { l: 'Times', w: 90, f: 0, card: 'secondary' },
          { l: 'Total late', w: 100, f: 0, card: 'secondary' },
          { l: 'Worst', w: 110, f: 0 },
          { l: 'Most recent (IST)', card: 'secondary' },
        ]}
        rows={byPerson.map((x) => {
          const sh = shiftOf(x.p)
          return {
            id: x.p.id,
            onClick: () => openPerson(x.p.id),
            c: [
              {
                raw: (
                  <Inline gap={8}>
                    <Avatar name={x.p.n} />
                    <span className="font-semibold">{x.p.n}</span>
                  </Inline>
                ),
                sort: x.p.n,
              },
              { v: `${sh.n} ${sh.from}`, tone: 'gr', small: true, sort: sh.from },
              { v: x.n, tone: x.n >= REPEAT_AT ? 'bad' : undefined },
              { v: hm(x.mins), sort: x.mins },
              { v: `${x.worst}m`, tone: x.worst >= 45 ? 'warn' : undefined, sort: x.worst },
              {
                v: (
                  <>
                    {x.last ? (
                      <>
                        {fmtDate(x.last.d)} · in at {x.last.at}
                      </>
                    ) : (
                      '—'
                    )}
                    <div className="tf-cell-sub">{x.last?.why ?? <span className="tf-muted">no reason given</span>}</div>
                  </>
                ),
                small: true,
                sort: x.last ? +x.last.d : undefined,
              },
            ],
          }
        })}
        emptyText="Nobody has been late in this range."
      />
      </>
      ) : null}

      {showPunches ? (
      <>
      <FilterBar label="Filter late logins" facets={<>
        {filters.map(([k, label, n]) => (
          <Pill key={k} on={filter === k} count={n} onClick={() => pickFilter(k)}>
            {label}
          </Pill>
        ))}
        <Select label="Sort by" className={inBar} value={order} onChange={setOrder} options={[['date', 'Sort: date, newest first'], ['name', 'Sort: name'], ['team', 'Sort: team']]} />
      </>} />
      <Held>
      <DataTable
        mobile="cards"
       
        noun="late punches"
        min={reference ? 800 : 900}
        cols={[
          { l: 'Date', w: reference ? 100 : 110, f: 0 },
          { l: 'Who', w: reference ? 160 : 180, f: 0 },
          reference ? { l: 'Shift', w: 100, f: 0, hideBelow: 'xl' } : { l: 'Shift', w: 120, f: 0 },
          { l: 'Due in (IST)', w: reference ? 90 : 110, f: 0 },
          { l: 'Punched (IST)', w: reference ? 100 : 110, f: 0 },
          { l: 'Late by', w: reference ? 70 : 90, f: 0 },
          { l: 'Reason given' },
          { l: '', w: 100, f: 0, sort: false },
        ]}
        rows={sorted.map((x) => ({
          id: x.id,
          c: [
            { v: fmtDate(x.d), sort: +x.d },
            {
              raw: (
                <Inline gap={8}>
                  <Avatar name={whoName(x.who)} />
                  <span className="font-semibold">{whoName(x.who)}</span>
                </Inline>
              ),
              sort: whoName(x.who),
            },
            { v: x.shift, tone: 'gr', small: true },
            { v: x.due, sort: x.due },
            { v: x.at, sort: x.at },
            { v: `${x.mins}m`, tone: x.mins >= 45 ? 'warn' : undefined, sort: x.mins },
            {
              raw: (
                <span className="text-13">
                  {x.waived ? <Chip kind="b">Waived</Chip> : null} {x.why ?? 'none'}
                </span>
              ),
              sort: x.why ?? undefined,
            },
            {
              raw: (
                <span className="tf-reveal">
                <Btn
                  variant="ghost"
                  size="sm"
                  aria-label={`${x.waived ? 'Undo the waiver for' : 'Waive'} ${whoName(x.who)}, ${fmtDate(x.d)}`}
                  onClick={() => {
                    const next = !x.waived
                    setTouched((t) => [...t, x.id])
                    if (refuse(clock.setWaived(x.id, next)))
                      toast({
                        title: next ? 'Waived' : 'Waiver removed',
                        rec: whoName(x.who),
                        ...(next ? { text: 'It stays in the log.' } : {}),
                        action: { label: 'Undo', undo: true, on: () => void refuse(clock.setWaived(x.id, !next)) },
                      })
                  }}
                >
                  {x.waived ? 'Undo' : 'Waive'}
                </Btn>
                </span>
              ),
            },
          ],
        }))}
        emptyText={
          filter === 'all'
            ? 'Nobody has been late in this range. A punch after the shift start and its grace period shows up here.'
            : 'No late punch fits this filter. Choose All to see every one.'
        }
      />
      </Held>
      </>
      ) : null}
    </>
  )
}
