import { useMemo } from 'react'
import { useStageName } from '@/domain/company/naming'
import { DeliveryColumns } from '@/shared/ui/DeliveryColumns'
import type { Range } from '@/shared/lib/range'
import { windowColumns } from '@/features/insight/reports/reportSeries'
import { BarRow } from '@/shared/ui/Bar'
import { Card, CardHead, Label } from '@/shared/ui/Card'
import { Press } from '@/shared/ui/Button'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { SectionHead } from '@/shared/ui/PageHead'
import { DataTable } from '@/shared/ui/DataTable'
import { hh } from '@/domain/assignment/sla'
import type { Delivery } from '@/data/deliveries'
import { groupRows, worstLate, type StageRow } from './deliveryStats'
import { fmtDate } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'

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
              <td className={`tf-cell-num ${g.pct >= 95 ? 'text-success-strong' : g.pct >= 85 ? 'text-warning-strong' : 'text-destructive-strong'}`}>{g.pct}%</td>
              <td className={`tf-cell-num ${g.late ? 'text-warning-strong' : 'text-muted-foreground'}`}>{g.late || '—'}</td>
              <td className="tf-cell-num">{hh(g.med)}</td>
              <td className="tf-cell-num text-muted-foreground">{g.promise}h</td>
            </tr>
          ))}
          <tr>
            <td className="font-bold">All</td>
            <td className="tf-cell-num font-bold bg-muted">{d.length}</td>
            <td className="tf-cell-num font-bold bg-muted">{pct}%</td>
            <td className="tf-cell-num font-bold bg-muted">{late}</td>
            <td className="tf-cell-num font-bold bg-muted">{hh(med)}</td>
            <td className="tf-cell-num font-bold bg-muted">—</td>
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
  totMed,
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
  totMed: number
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
      <div className="mt-4.5">
        <DeliveryColumns title={`Delivered by day, ${window.label}`} days={days} />
      </div>
      <Card padded top={18}>
        <Label>Where the time goes</Label>
        <Note margin="6px 0 14px">
          Median hours per department against the budget it was given. The pale bar is the budget from{' '}
          {mayOpenCompany ? (
            <Press className="text-primary font-semibold" onClick={onBudgets}>
              Company → Stage budgets
            </Press>
          ) : (
            'Company → Stage budgets'
          )}
          ; the solid bar is what actually happened.
        </Note>
        {stages.map((x) => (
          <BarRow
            key={x.st}
            cols="118px 1fr 160px"
            padding="7px 0"
            label={stageName(x.st)}
            value={x.med}
            max={Math.max(totMed, 1)}
            budget={{ value: x.budget, max: Math.max(totMed, 1) }}
            tone={x.med > x.budget ? 'warn' : undefined}
            right={
              <>
                <span className="block">{hh(x.med)} / {hh(x.budget)} budget</span>
                <span className={`block text-xs ${x.overPct > 25 ? 'text-warning-strong' : 'text-muted-foreground'}`}>{x.overPct}% of orders over</span>
              </>
            }
          />
        ))}
        {worst ? (
          <Note top={12}>
            <b>{stageName(worst.st)}</b> misses its checkpoint on {worst.overPct}% of orders —{' '}
            {worst.overPct > 25
              ? 'either the budget is wrong or the department is under-resourced, and the two need telling apart before anything is fixed.'
              : 'which is within tolerance. No stage is systematically starved.'}
          </Note>
        ) : null}
      </Card>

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
          { l: '#', w: 40, f: 0, sort: false },
          { l: 'Delivered', w: 130, f: 0 },
          { l: 'Order', w: 130, f: 0 },
          { l: 'Promise', w: 110, f: 0 },
          { l: 'Took', w: 120, f: 0 },
          { l: 'Over by', w: 130, f: 0 },
          { l: 'Where it went' },
        ]}
        rows={worstLate(late, 12).map(({ x, over: bad }, xi) => {
          const [top] = bad
          return {
            id: x.id,
            c: [
              { v: xi + 1, mono: true, tone: 'gr' },
              { v: fmtDate(x.d), mono: true, sort: +x.d },
              { v: x.id, mono: true, s: `${x.cl} · ${x.pr}` },
              { v: `${x.slaH}h`, mono: true, sort: x.slaH },
              { v: hh(x.hrs), mono: true, tone: 'bad', sort: x.hrs },
              { v: `+${hh(x.hrs - x.slaH)}`, mono: true, tone: 'warn', sort: x.hrs - x.slaH },
              {
                raw: (
                  <div className="text-13">
                    {top ? (
                      <>
                        <b>{stageName(top.st)}</b> took {hh(top.h)} against {hh(top.c)}
                        {bad.length > 1 ? <span className="text-muted-foreground"> +{bad.length - 1} more over</span> : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground">no single stage — a doc request held it</span>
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
      {late.length ? (
        <Note top={10}>
          Every late delivery is attributed to the stage that actually overran, not to whoever happened
          to be holding it at the deadline.
        </Note>
      ) : null}
    </>
  )
}
