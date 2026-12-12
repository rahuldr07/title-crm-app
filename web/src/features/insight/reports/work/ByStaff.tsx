import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Select } from '@/shared/ui/Controls'
import { Combobox } from '@/shared/ui/Combobox'
import { useVariant } from '@/shared/lib/appearance'
import { Card, CardHead } from '@/shared/ui/Card'
import { inBar } from '@/shared/ui/style'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { EmbedHead, SectionHead } from '@/shared/ui/PageHead'
import { DeptChart, WorkFilter, WorkTable, useWorkFilter } from './WorkRows'
import { workloadCsv } from '@/features/insight/reports/reportCsv'
import { useReportExport } from '@/features/insight/reports/reportExport'
import { DataTable } from '@/shared/ui/DataTable'
import { FocusKpis, type FocusCard } from '@/features/insight/reports/FocusKpis'
import { WorkFocus } from './WorkFocus'
import { useLiveWork } from '@/domain/orders/liveWork'
import { AVAIL } from '@/data/people'
import { useStaff } from '@/domain/people/roster'
import { BarGrid, Split } from '@/shared/ui/Bar'
import { labelOf } from '@/shared/lib/format'
import { loadOf, useDayLoads } from '@/domain/orders/dayLoad'
import { Inline, Note } from '@/shared/ui/Layout'

export function ByStaff({ initial }: { initial?: string | undefined }) {
  const everyone = useStaff()
  const loads = useDayLoads(everyone)
  const { work, worked, totDone, totPend } = useLiveWork()
  useReportExport(() => workloadCsv(worked, false))
  const navigate = useGo()
  const stageName = useStageName()
  const [sel, setSel] = useState(initial ?? 'all')
  const [focus, setFocus] = useState('all')
  const [dept, setDept] = useState('')
  const reference = useVariant() === 'reference'
  const depts = [...new Set(worked.flatMap((x) => x.s.dep))]
  const { filter, setFilter, query, setQuery, match, empty, narrowed } = useWorkFilter()

  const picker = (
    <Select
      label="Staff member"
      style={{ minWidth: 210 }}
      value={sel}
      onChange={setSel}
      options={[
        ['all', `All staff (${worked.length})`],
        ...worked.map((x) => [x.s.id, `${x.s.n}: ${x.done} done, ${x.pend} pending`] as const),
      ]}
    />
  )

  const r = sel !== 'all' ? work[sel] : null

  if (!r) {
    const cards: FocusCard[] = [
      {
        key: 'all',
        title: reference ? 'Tasks assigned today' : 'Stage tasks today',
        value: totDone + totPend,
        detail: `${reference ? 'Across' : 'across'} ${worked.length} people`,
        count: totDone + totPend,
      },
      {
        key: 'done',
        title: 'Completed',
        value: <span className="text-success-text">{totDone}</span>,
        ...(reference ? { tone: 'ok' as const } : {}),
        detail: `${totDone + totPend ? Math.round((totDone / (totDone + totPend)) * 100) : 0}% ${reference ? 'of tasks completed' : 'of the day'}`,
        count: totDone,
      },
      {
        key: 'pend',
        title: reference ? 'Pending tasks' : 'Still pending',
        value: totPend,
        tone: 'warn',
        detail: <span className="text-warning-text">{reference ? 'Awaiting completion' : 'on someone\'s desk now'}</span>,
        count: totPend,
      },
      {
        key: 'idle',
        title: reference ? 'Staff with pending work' : 'Still holding work',
        value: worked.filter((x) => x.pend > 0).length,
        detail: reference ? `Of ${worked.length} staff assigned work` : `of the ${worked.length} given work today · live load is on Team`,
        count: everyone.filter((x) => x.dep.length).length,
      },
    ]
    const shown = worked.filter((x) => !dept || x.s.dep.includes(dept))
    const filterProps = {
      search: 'Search staff',
      parts: dept ? [`in ${stageName(dept)}`] : [],
      ...(dept ? { onClear: () => setDept('') } : {}),
    }
    const emptyText = worked.length ? (reference ? 'Nobody matches these filters. Reset them to see everyone.' : 'Nobody matches. Clear the filters to see everyone.') : 'Nobody has stage work today. People appear here as soon as the engine assigns them an order.'
    const staffCell = (x: (typeof worked)[number]) => ({
      raw: (
        <>
          <Inline gap={8}>
            <Avatar
              name={x.s.n}
              title={`Open ${x.s.n}`}
              onClick={() => navigate({ to: '/people/$personId', params: { personId: x.s.id } })}
            />
            <div>{x.s.n}</div>
          </Inline>
          {x.s.avail !== 'ok' ? <div className="tf-cell-sub">{labelOf(AVAIL, x.s.avail)[0]}</div> : null}
        </>
      ),
      sort: x.s.n,
    })
    const searchOf = (x: (typeof worked)[number]) => `${x.s.n} ${x.s.dep.map(stageName).join(' ')}`

    if (!reference)
      return (
        <>
          <EmbedHead
            title="Staff workload"
            actions={picker}
          />

          <FocusKpis focus={focus} onFocus={setFocus} cards={cards} />

          {focus !== 'all' ? (
            <WorkFocus focus={focus} mode="staff" onBack={() => setFocus('all')} />
          ) : (
            <>
          <DeptChart />
          <SectionHead>Everyone, completed against pending</SectionHead>
          <DataTable
            noun="people"
            min={720}
            {...filterProps}
            facets={depts.length > 1 ? <Combobox facet label="Department" options={depts.map((d) => [d, stageName(d)] as const)} value={dept} onChange={setDept} /> : undefined}
            cols={[
              { l: 'Staff', w: 180, f: 0 },
              { l: 'Departments', w: 150, f: 0 },
              { l: 'Completed / pending' },
              { l: 'Total', w: 90, f: 0, num: true },
            ]}
            rows={shown.map((x) => ({
              id: x.s.id,
              search: searchOf(x),
              onClick: () => setSel(x.s.id),
              c: [
                staffCell(x),
                { v: x.s.dep.map(stageName).join(', '), small: true, tone: 'gr' },
                {
                  raw: (
                    <>
                      <Split pct={x.pct} />
                      <div className="tf-cell-sub font-mono tabular-nums">
                        {x.done} done · {x.pend} to go · {x.pct}%
                      </div>
                    </>
                  ),
                  sort: x.pct,
                },
                { v: x.tot, mono: true },
              ],
            }))}
            emptyText={emptyText}
          />
          <Note top={12}>
            Filled: completed. Open anyone for their orders.
          </Note>

            </>
          )}
        </>
      )

    return (
      <>
        <FocusKpis focus={focus} onFocus={setFocus} cards={cards} />

        {focus !== 'all' ? (
          <WorkFocus focus={focus} mode="staff" onBack={() => setFocus('all')} />
        ) : (
          <>
        <Card top={16} bottom={16}>
        <CardHead title="Staff workload" actions={picker} />
        <DataTable
          noun="people"
          frame={false}
          min={720}
          {...filterProps}
          facets={depts.length > 1 ? <Select label="Filter by department" className={inBar} options={[['', 'All departments'] as const, ...depts.map((d) => [d, stageName(d)] as const)]} value={dept} onChange={setDept} /> : undefined}
          reset="Reset filters"
          cols={[
            { l: 'Staff', w: 170, f: 0 },
            { l: 'Department', w: 120, f: 0 },
            { l: 'Completed', w: 90, f: 0, num: true },
            { l: 'Pending', w: 80, f: 0, num: true },
            { l: 'Total', w: 70, f: 0, num: true },
            { l: 'Progress' },
          ]}
          rows={shown.map((x) => ({
            id: x.s.id,
            search: searchOf(x),
            onClick: () => setSel(x.s.id),
            c: [
              staffCell(x),
              { v: x.s.dep.map(stageName).join(', '), small: true, tone: 'gr' },
              { v: x.done, mono: true },
              { v: x.pend, mono: true },
              { v: x.tot, mono: true },
              {
                raw: (
                  <span className="flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <Split pct={x.pct} />
                    </span>
                    <span className="w-10 text-right text-13 tabular-nums">{x.pct}%</span>
                  </span>
                ),
                sort: x.pct,
              },
            ],
          }))}
          emptyText={emptyText}
        />
        </Card>
        <DeptChart />
        <Note top={12}>
          The bar is completed against everything given today. Open anyone for their orders.
        </Note>

          </>
        )}
      </>
    )
  }

  const openOrder = (orderId: string) => navigate({ to: '/orders/$orderId', params: { orderId } })
  const items = match(r.items)

  return (
    <>
      <Btn variant="outline" size="sm" className="mb-3.5" onClick={() => setSel('all')}>
        ← All staff
      </Btn>
      <EmbedHead
        title={r.s.n}
        sub={`${r.s.dep.map(stageName).join(', ')} · target ${r.s.cap} a day · ${labelOf(AVAIL, r.s.avail)[0]}`}
        actions={
          <>
            <Btn
              variant="outline"
              size="sm"
              onClick={() => navigate({ to: '/people/$personId', params: { personId: r.s.id } })}
            >
              Full profile
            </Btn>
            {picker}
          </>
        }
      />

      <Kpis plain>
        <Kpi title="Assigned today" value={r.tot} detail={`of a ${r.s.cap} target`} />
        <Kpi title="Completed" value={r.done} valueTone="ok" detail={`${r.pct}%`} />
        <Kpi
          title="Pending"
          value={r.pend}
          tone={r.pend ? 'warn' : undefined}
          detail={r.pend ? 'still on their desk' : 'nothing outstanding'} detailTone={r.pend ? 'warn' : 'ok'}
        />
        <Kpi
          title="Room left"
          value={Math.max(0, r.s.cap - loadOf(loads, r.s.id))}
          detail={
            loadOf(loads, r.s.id) >= r.s.cap ? (
              <span className="text-warning-text">at target</span>
            ) : (
              'before the target'
            )
          }
        />
      </Kpis>

      <SectionHead>By stage</SectionHead>
      <Card padded>
        {Object.entries(r.stages).map(([stage, v]) => {
          const pct = v.done + v.pend ? Math.round((v.done / (v.done + v.pend)) * 100) : 0
          return (
            <BarGrid key={stage} cols="130px 1fr 130px" gap={12} padding="7px 0">
              <span>{stageName(stage)}</span>
              <Split pct={pct} />
              <span className="font-mono tabular-nums text-foreground text-right text-13">
                <span className="text-success-text">{v.done}</span> / <span className="text-warning-text">{v.pend}</span>
              </span>
            </BarGrid>
          )
        })}
        <Note size="label" top={10}>
          Completed / pending per stage this person works.
        </Note>
      </Card>

      <SectionHead>Their orders</SectionHead>
      <WorkFilter
        filter={filter}
        onFilter={setFilter}
        counts={{ all: r.tot, done: r.done, pend: r.pend }}
        query={query}
        onQuery={setQuery}
      />
      <WorkTable
        items={items}
        mode="stage"
        min={800}
        emptyText={empty(`Nothing ${filter === 'done' ? 'completed' : filter === 'pend' ? 'pending' : 'assigned'} for ${r.s.n} today.`)}
        onOpen={openOrder}
        narrowed={narrowed(r.tot)}
      />
    </>
  )
}
