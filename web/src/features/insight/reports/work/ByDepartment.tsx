import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Meter, Split } from '@/shared/ui/Bar'
import { toneText } from '@/shared/ui/style'
import { Btn } from '@/shared/ui/Button'
import { Select } from '@/shared/ui/Controls'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { EmbedHead, SectionHead } from '@/shared/ui/PageHead'
import { DeptChart, WorkFilter, WorkTable, useWorkFilter } from './WorkRows'
import { workloadCsv } from '@/features/insight/reports/reportCsv'
import { useReportExport } from '@/features/insight/reports/reportExport'
import { DataTable } from '@/shared/ui/DataTable'
import { FocusKpis } from '@/features/insight/reports/FocusKpis'
import { WorkFocus } from './WorkFocus'
import { useLiveWork } from '@/domain/orders/liveWork'
import { useStaff } from '@/domain/people/roster'
import { openExceptions, pipelineToday, useOrderState } from '@/domain/orders/orders'
import { AVAIL } from '@/data/people'
import { labelOf } from '@/shared/lib/format'
import { loadOf, teamLoad, useDayLoads } from '@/domain/orders/dayLoad'
import { Inline, Note } from '@/shared/ui/Layout'
import { capacityWarn, deptLoadRows, thinDepartments } from './workload'
import { useVariant } from '@/shared/lib/appearance'

const FOCI = ['all', 'done', 'pend', 'exc']

export function ByDepartment({
  initial,
  initialFocus,
  onOpenStaff,
}: {
  initial?: string | undefined
  initialFocus?: string | undefined
  onOpenStaff: (id: string) => void
}) {
  const reference = useVariant() === 'reference'
  const { depts, dwork } = useLiveWork()
  const loads = useDayLoads(useStaff())
  useOrderState()
  const open = openExceptions()
  const openIn = (stage: string) => open.filter((e) => e.stage === stage).length
  useReportExport(() => workloadCsv(depts, true))
  const navigate = useGo()
  const stageName = useStageName()
  const [sel, setSel] = useState(initial ?? 'all')
  const [focus, setFocus] = useState(initialFocus && FOCI.includes(initialFocus) ? initialFocus : 'all')
  const { filter, setFilter, query, setQuery, match, empty, narrowed } = useWorkFilter()

  const picker = (
    <Select
      label="Department"
      style={{ minWidth: 230 }}
      value={sel}
      onChange={setSel}
      options={[
        ['all', `All departments (${depts.length})`],
        ...depts.map((x) => [x.d, `${stageName(x.d)}: ${x.done} done, ${x.pend} pending`] as const),
      ]}
    />
  )

  const r = sel !== 'all' ? dwork[sel] : null

  if (!r) {
    const td = depts.reduce((a, x) => a + x.done, 0)
    const tp = depts.reduce((a, x) => a + x.pend, 0)
    const tu = open.length
    const thin = thinDepartments(depts)

    return (
      <>
        <EmbedHead
          title="Department workload"
          sub={`${pipelineToday().orders.length} orders · ${depts.filter((x) => x.auto).length} departments assigned automatically`}
          actions={picker}
        />

        {thin.length ? (
          <Banner
            tone="warning"
            title={`${thin.map((x) => stageName(x.d)).join(' and ')} ${thin.length === 1 ? 'has' : 'have'} one person or none available`}
          >
            {thin.map((x) => `${stageName(x.d)}: ${x.staff.length} member${x.staff.length === 1 ? '' : 's'}, ${x.avail} available today.`).join(' ')}{' '}
            A department this thin stops the moment that person is away. Decide whether to train a second person or
            accept the risk.
          </Banner>
        ) : null}

        <FocusKpis
          focus={focus}
          onFocus={setFocus}
          cards={[
            {
              key: 'all',
              title: reference ? 'Tasks assigned today' : 'Stage tasks today',
              value: td + tp,
              detail: `on ${pipelineToday().orders.length} orders`,
              count: td + tp,
            },
            {
              key: 'done',
              title: 'Completed',
              value: <span className="text-success-text">{td}</span>,
              detail: `${td + tp ? Math.round((td / (td + tp)) * 100) : 0}% ${reference ? 'of tasks completed' : 'of the day'}`,
              count: td,
            },
            {
              key: 'pend',
              title: reference ? 'Pending tasks' : 'Still pending',
              value: tp,
              tone: 'warn',
              detail: <span className="text-warning-text">in a queue right now</span>,
              count: tp,
            },
            {
              key: 'exc',
              title: 'Unplaced',
              value: tu,
              tone: tu ? 'bad' : undefined,
              detail: (
                <span className={tu ? 'text-danger-text' : 'text-success-text'}>{tu ? 'no one could take them' : 'none'}</span>
              ),
              count: tu,
            },
          ]}
        />

        {focus !== 'all' ? (
          <WorkFocus focus={focus} mode="dept" onBack={() => setFocus('all')} />
        ) : (
          <>
        <DeptChart />
        <SectionHead>Every department, completed against pending</SectionHead>
        <DataTable
          noun="departments"
          min={1000}
          cols={[
            { l: 'Department', w: 150, f: 0 },
            { l: 'People', w: 110, f: 0 },
            { l: 'Completed / pending' },
            { l: 'Done', w: 85, f: 0 },
            { l: 'Pending', w: 85, f: 0 },
            { l: 'Unplaced', w: 85, f: 0 },
            { l: 'Capacity used', w: 130, f: 0 },
          ]}
          rows={deptLoadRows(depts, loads, open).map(({ x, used, unplaced }) => ({
            id: x.d,
            onClick: () => setSel(x.d),
            c: [
              { v: <b>{stageName(x.d)}</b>, small: true, s: x.auto ? undefined : 'exception branch', sort: stageName(x.d) },
              {
                v: x.staff.length ? (
                  <>
                    {x.avail}
                    <span className="text-foreground"> / {x.staff.length}</span>
                  </>
                ) : (
                  '—'
                ),
                s: x.staff.length ? 'available' : 'nobody in',
                mono: true,
                sort: x.avail,
              },
              {
                raw: x.tot ? (
                  <>
                    <Split pct={x.pct} />
                    <div className="tf-cell-sub">{x.pct}% complete</div>
                  </>
                ) : (
                  <span className="text-foreground text-13">not auto-assigned</span>
                ),
                sort: x.tot ? x.pct : undefined,
              },
              { v: x.done || '—', mono: true, tone: 'ok' },
              { v: x.pend || '—', mono: true, tone: x.pend ? 'warn' : 'gr' },
              { v: unplaced || '—', mono: true, tone: unplaced ? 'bad' : 'gr' },
              {
                raw: x.cap ? (
                  <>
                    <Meter value={used} max={x.cap} tone={capacityWarn(Math.round((used / x.cap) * 100), unplaced)} />
                    <div className="tf-cell-sub">
                      {used} of {x.cap}
                    </div>
                  </>
                ) : (
                  '—'
                ),
                sort: x.cap ? used / x.cap : 0,
              },
            ],
          }))}
          emptyText="No department has been set up yet. Add departments under Company, and their work appears here."
        />
        <Note top={12}>
          {stageName('Doc Req')} is an exception branch, outside the automatic pass and the counts above.
        </Note>
          </>
        )}
      </>
    )
  }

  const openOrder = (orderId: string) => navigate({ to: '/orders/$orderId', params: { orderId } })
  const items = match(r.items)
  const used = teamLoad(loads, r.free)
  const cu = r.cap ? Math.round((used / r.cap) * 100) : 0
  const capTone = capacityWarn(cu, openIn(r.d))

  return (
    <>
      <Btn variant="outline" size="sm" className="mb-3.5" onClick={() => setSel('all')}>
        ← All departments
      </Btn>
      <EmbedHead
        title={stageName(r.d)}
        sub={`${r.staff.length} member${r.staff.length === 1 ? '' : 's'} · ${r.avail} available today${r.auto ? '' : ' · assigned on demand'}`}
        actions={picker}
      />

      {r.auto && r.avail <= 1 ? (
        <Banner tone="warning" title={`${r.avail ? 'One person' : 'Nobody'} available in ${stageName(r.d)}`}>
          {r.staff.map((s) => `${s.n} — ${labelOf(AVAIL, s.avail)[0].toLowerCase()}`).join(', ')}.{' '}
          {r.avail ? 'If they are away, this stage stops.' : 'Anything needing this stage today has nowhere to go.'}
        </Banner>
      ) : null}

      <Kpis plain>
        <Kpi title="Assigned today" value={r.tot} detail="" />
        <Kpi title="Completed" value={r.done} valueTone="ok" detail={`${r.pct}%`} />
        <Kpi
          title="Pending"
          value={r.pend}
          tone={r.pend ? 'warn' : undefined}
          detail={r.pend ? 'in the queue' : 'clear'} detailTone={r.pend ? 'warn' : 'ok'}
        />
        <Kpi
          title="Unplaced"
          value={openIn(r.d)}
          tone={openIn(r.d) ? 'bad' : undefined}
          detail={
            <span className={openIn(r.d) ? 'text-danger-text' : 'text-success-text'}>
              {openIn(r.d) ? 'became exceptions' : 'none'}
            </span>
          }
        />
        <Kpi
          title="Capacity used"
          value={`${cu}%`}
          detail={
            <span className={capTone && toneText[capTone]}>
              {used} of {r.cap}
            </span>
          }
        />
      </Kpis>

      <SectionHead>Who is in {stageName(r.d)}</SectionHead>
      <DataTable
        noun="people"
        min={700}
        cols={[
          { l: 'Person', w: 190, f: 0 },
          { l: 'Completed / pending' },
          { l: 'Done', w: 85, f: 0 },
          { l: 'Pending', w: 85, f: 0 },
          { l: 'Load', w: 130, f: 0 },
        ]}
        rows={r.staff.map((s) => {
          const v = r.people[s.id] ?? { done: 0, pend: 0 }
          const tt = v.done + v.pend
          const pct = tt ? Math.round((v.done / tt) * 100) : 0
          return {
            id: s.id,
            onClick: () => onOpenStaff(s.id),
            c: [
              {
                raw: (
                  <>
                    <Inline gap={8}>
                      <Avatar
                        name={s.n}
                        title={`Open ${s.n}`}
                        onClick={() => navigate({ to: '/people/$personId', params: { personId: s.id } })}
                      />
                      <div>{s.n}</div>
                    </Inline>
                    {s.avail !== 'ok' ? <div className="tf-cell-sub text-danger-text">{labelOf(AVAIL, s.avail)[0]}</div> : null}
                  </>
                ),
                sort: s.n,
              },
              {
                raw: tt ? (
                  <Split pct={pct} />
                ) : (
                  <span className="text-foreground text-13">{s.avail === 'ok' ? 'nothing assigned today' : 'unavailable'}</span>
                ),
                sort: tt ? pct : undefined,
              },
              { v: v.done || '—', mono: true, tone: 'ok' },
              { v: v.pend || '—', mono: true, tone: v.pend ? 'warn' : 'gr' },
              {
                v: (
                  <>
                    {loadOf(loads, s.id)}
                    <span className="text-foreground"> / {s.cap}</span>
                  </>
                ),
                mono: true,
                sort: loadOf(loads, s.id),
              },
            ],
          }
        })}
        emptyText={`Nobody belongs to ${stageName(r.d)} yet. Add people to it under Company → Staff so its stages can be assigned.`}
      />

      <SectionHead>Orders at this stage</SectionHead>
      <WorkFilter
        filter={filter}
        onFilter={setFilter}
        counts={{ all: r.tot, done: r.done, pend: r.pend }}
        query={query}
        onQuery={setQuery}
      />
      <WorkTable
        items={items}
        mode="who"
        min={840}
        emptyText={
          r.auto
            ? empty(`Nothing ${filter === 'done' ? 'completed' : filter === 'pend' ? 'pending' : 'assigned'} in ${stageName(r.d)} today.`)
            : `${stageName(r.d)} is an exception branch — work only arrives when an order needs it. Raise a document request on an order to send it here.`
        }
        onOpen={openOrder}
        narrowed={narrowed(r.tot)}
      />
    </>
  )
}
