import { useMemo } from 'react'
import { useStageName } from '@/domain/company/naming'
import { DeliveryColumns } from '@/shared/ui/DeliveryColumns'
import type { Range } from '@/shared/lib/range'
import { windowColumns } from '@/features/insight/reports/reportSeries'
import { StackBar } from '@/shared/ui/BarCharts'
import { HUES } from '@/shared/lib/hue'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { LinkButton } from '@/shared/ui/Button'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { SectionHead } from '@/shared/ui/PageHead'
import { DataTable } from '@/shared/ui/DataTable'
import { hh } from '@/domain/assignment/sla'
import type { Delivery } from '@/data/deliveries'
import { groupRows, worstLate, type StageRow } from './deliveryStats'
import { fmtDate } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'

const CALM = HUES.filter((h) => h !== 'amber')

function TurnaroundGroup({
  d,
  by,
  label,
  pct,
  late,
  med,
}: {
  d: Delivery[]
  by: 'cl' | 'pr'
  label: string
  pct: number
  late: number
  med: number
}) {
  return (
    <Card>
      <CardHead title={`By ${label}`} />
      <MatrixTable label={`Turnaround by ${label}`} min={500}>
        <thead>
          <tr>
            <Th>{label.charAt(0).toUpperCase() + label.slice(1)}</Th>
            <Th num>Delivered</Th>
            <Th num>On time</Th>
            <Th num>Late</Th>
            <Th num>Median</Th>
            <Th num>Promise</Th>
          </tr>
        </thead>
        <tbody>
          {groupRows(d, by).map((g) => (
            <tr key={g.k}>
              <td>
                <b>{g.k}</b>
              </td>
              <td className="tf-cell-num">{g.delivered}</td>
              <td className={`tf-cell-num ${g.pct >= 95 ? 'text-success-text' : g.pct >= 85 ? 'text-warning-text' : 'text-danger-text'}`}>{g.pct}%</td>
              <td className={`tf-cell-num ${g.late ? 'text-warning-text' : 'text-foreground'}`}>{g.late || '—'}</td>
              <td className="tf-cell-num">{hh(g.med)}</td>
              <td className="tf-cell-num text-foreground">{g.promise}h</td>
            </tr>
          ))}
          <tr>
            <td className="font-semibold">All</td>
            <td className="tf-cell-num font-semibold bg-surface2">{d.length}</td>
            <td className="tf-cell-num font-semibold bg-surface2">{pct}%</td>
            <td className="tf-cell-num font-semibold bg-surface2">{late}</td>
            <td className="tf-cell-num font-semibold bg-surface2">{hh(med)}</td>
            <td className="tf-cell-num font-semibold bg-surface2">—</td>
          </tr>
        </tbody>
      </MatrixTable>
    </Card>
  )
}

export function TurnaroundOverview({
  d,
  late,
  stages,
  worst,
  pct,
  med,
  mayOpenCompany,
  onBudgets,
  window,
}: {
  d: Delivery[]
  late: Delivery[]
  stages: StageRow[]
  worst: StageRow | undefined
  pct: number
  med: number
  mayOpenCompany: boolean
  onBudgets: () => void
  window: Range
}) {
  const stageName = useStageName()
  const days = useMemo(() => windowColumns(d, window), [d, window])
  return (
    <>
      <Card top={18}>
        <CardHead title="Where the time went, on an average order" />
        <CardBody>
          <StackBar
            label="Median hours in each stage"
            parts={stages.map((x, i) => ({
              name: `${stageName(x.st)} · ${hh(x.budget)} budget · ${x.overPct}% of orders over`,
              tone: x.med > x.budget ? 'amber' : (CALM[i % CALM.length] ?? 'accent'),
              value: x.med,
              text: x.med > x.budget ? `${hh(x.med)}, over budget` : hh(x.med),
            }))}
          />
          <Note top={16}>
            Median hours in each stage, beside its budget from{' '}
            {mayOpenCompany ? (
              <LinkButton onClick={onBudgets}>
                Company → Stage budgets
              </LinkButton>
            ) : (
              'Company → Stage budgets'
            )}
            .
            {worst ? (
              <>
                {' '}
                <b>{stageName(worst.st)}</b> misses its checkpoint on {worst.overPct}% of orders: {worst.overPct > 25 ? 'check its budget or its staffing.' : 'within tolerance.'}
              </>
            ) : null}
          </Note>
        </CardBody>
      </Card>
      <div className="mt-4.5">
        <DeliveryColumns title={`Delivered by day, ${window.label}`} days={days} />
      </div>

      <div className="mt-4.5 grid grid-cols-1 gap-4.5">
        <TurnaroundGroup d={d} by="cl" label="client" pct={pct} late={late.length} med={med} />
        <TurnaroundGroup d={d} by="pr" label="product" pct={pct} late={late.length} med={med} />
      </div>

      <SectionHead>
        {late.length ? `The ${Math.min(late.length, 12)} worst overruns` : 'Worst overruns'}
      </SectionHead>
      <DataTable
        noun="late deliveries"
        min={860}
        cols={[
          { l: 'Delivered', w: 130, f: 0 },
          { l: 'Order', w: 130, f: 0 },
          { l: 'Promise', w: 110, f: 0 },
          { l: 'Took', w: 120, f: 0 },
          { l: 'Over by', w: 130, f: 0 },
          { l: 'Where it went' },
        ]}
        rows={worstLate(late, 12).map(({ x, over: bad }) => {
          const [top] = bad
          return {
            id: x.id,
            c: [
              { v: fmtDate(x.d), sort: +x.d },
              { v: x.id, id: true, s: `${x.cl} · ${x.pr}` },
              { v: `${x.slaH}h`, mono: true, sort: x.slaH },
              { v: hh(x.hrs), mono: true, tone: 'bad', sort: x.hrs },
              { v: `+${hh(x.hrs - x.slaH)}`, mono: true, tone: 'warn', sort: x.hrs - x.slaH },
              {
                raw: (
                  <div className="text-13">
                    {top ? (
                      <>
                        <b>{stageName(top.st)}</b> took {hh(top.h)} against {hh(top.c)}
                        {bad.length > 1 ? <span className="text-foreground"> +{bad.length - 1} more over</span> : null}
                      </>
                    ) : (
                      <span className="text-foreground">no single stage — a doc request held it</span>
                    )}
                  </div>
                ),
                sort: top ? top.h - top.c : 0,
              },
            ],
          }
        })}
        emptyText="Nothing was late in this range. Pick a longer range above to look further back."
      />
    </>
  )
}
