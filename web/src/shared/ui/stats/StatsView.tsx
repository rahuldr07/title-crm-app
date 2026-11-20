import type { ReactNode } from 'react'
import { stageLabel } from '@/domain/orders/stageLabel'
import { placeName } from '@/domain/attendance/place'
import { hoursText, type MonthStats, type Output } from '@/domain/stats/personStats'
import { Meter } from '@/shared/ui/Bar'
import { ColumnChart } from '@/shared/ui/BarCharts'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { DataTable } from '@/shared/ui/DataTable'
import { KeyValues } from '@/shared/ui/DetailList'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'

export function StatsView({ stats, zone, output, label }: { stats: MonthStats; zone: string; output: ReactNode; label: string }) {
  const h = stats.hours
  const share = h.expectedToDate ? Math.round((h.workedMins / h.expectedToDate) * 100) : 0
  return (
    <>
      <Kpis label={`Summary for ${label}`}>
        {stats.tiles.map((t) => (
          <Kpi key={t.title} title={t.title} value={t.value} detail={t.detail} valueTone={t.tone} tone={t.tone} />
        ))}
      </Kpis>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[1081px]:grid-cols-2">
        <Card>
          <CardHead title="Hours" />
          <CardBody>
            <p className="m-0 mb-2 flex flex-wrap items-baseline gap-x-2">
              <b className="font-mono tabular-nums text-title">{hoursText(h.workedMins)}</b>
              <span>worked of {hoursText(h.expectedToDate)} expected so far</span>
            </p>
            <Meter value={h.workedMins} max={h.expectedToDate || 1} tone={share < 90 ? 'warn' : 'ok'} />
            <Note top={6}>
              {share}% of the schedule so far · {hoursText(h.expectedMonth)} for the whole month, after weekly offs, holidays and leave.
            </Note>
            <KeyValues
              rows={[
                ['Overtime approved', <b className="font-mono tabular-nums">{h.overtimeApproved ? hoursText(h.overtimeApproved) : 'None'}</b>],
                ['Overtime pending', <b className="font-mono tabular-nums">{h.overtimePending ? hoursText(h.overtimePending) : 'None'}</b>],
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHead title="Hours by week" />
          <CardBody>
            {stats.weeks.some((w) => w.hours > 0) ? (
              <ColumnChart
                short
                label="Hours worked, by week starting"
                series={[{ name: 'Hours', tone: 'accent' }]}
                groups={stats.weeks.map((w) => ({ x: w.x, values: [w.hours] }))}
                format={(v) => `${v}h`}
              />
            ) : (
              <Note margin={0}>No hours recorded yet this month.</Note>
            )}
          </CardBody>
        </Card>
      </div>
      <SectionHead>Day by day</SectionHead>
      <DataTable
        noun="days"
        mobile="cards"
        paged={false}
        min={900}
        cols={[
          { l: 'Date', w: 130, f: 0, card: 'primary' },
          { l: `In (${zone})`, w: 90, f: 0, card: 'secondary' },
          { l: `Out (${zone})`, w: 90, f: 0, card: 'secondary' },
          { l: 'Break', w: 90, f: 0, num: true, card: 'secondary' },
          { l: 'Hours', w: 100, f: 0, num: true, card: 'secondary' },
          { l: 'Worked from', w: 110, f: 0, card: 'secondary' },
          { l: 'Marks', card: 'secondary' },
        ]}
        rows={stats.rows.map((r) => {
          const hidden = r.firstIn === '—' && r.hours === '—'
          return {
          id: r.day,
          c: [
            { v: r.title, sort: r.day },
            { v: r.firstIn, mono: true, hidden },
            { v: r.lastOut, mono: true, hidden },
            { v: r.breakText, mono: true, hidden },
            { v: r.hours, mono: true, sort: r.workedMins, hidden },
            { v: r.place ? placeName(r.place) : '—', tone: r.place ? undefined : 'gr', hidden: hidden && !r.place },
            r.marks.length === 0
              ? { v: '—', tone: 'gr' }
              : {
              raw: (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  {r.marks.map((m) => (
                    <Chip key={m.label} kind={m.kind}>
                      {m.label}
                    </Chip>
                  ))}
                </span>
              ),
            },
          ],
          }
        })}
        emptyText="No days to show yet for this month."
      />
      <SectionHead>Work output</SectionHead>
      {output}
    </>
  )
}

export function OutputCard({ output, pending, failed }: { output: Output | null; pending?: boolean; failed?: boolean }) {
  return (
    <Card>
      <CardBody>
        {pending ? (
          <Note margin={0}>Reading the month’s work.</Note>
        ) : failed ? (
          <Note margin={0}>The month’s work could not be read from the server. Reload to try again.</Note>
        ) : output ? (
          <>
            <Kpis label="Work output">
              <Kpi title="Orders worked" value={output.orders} detail={output.timeMins === null ? 'with a stage finished this month' : 'with time recorded this month'} />
              {output.stages !== null ? <Kpi title="Stages finished" value={output.stages} detail="counted as on How I’m doing" /> : null}
              {output.onBudget !== null ? <Kpi title="On time" value={`${output.onBudget}%`} detail="of stages inside the time allowed, as on How I’m doing" /> : null}
              {output.timeMins !== null ? <Kpi title="Time on orders" value={hoursText(output.timeMins)} detail="from Start to Pause or Finish" /> : null}
              {output.averageMins !== null ? <Kpi title="Average per order" value={hoursText(output.averageMins)} detail="time on one order" /> : null}
            </Kpis>
            <KeyValues
              rows={output.byStage.map((x) => [stageLabel(x.stage), <b className="font-mono tabular-nums">{x.unit === 'mins' ? hoursText(x.value) : `${x.value} finished`}</b>])}
            />
          </>
        ) : (
          <Note margin={0}>No finished work in this month. Orders and stages show here once there is work.</Note>
        )}
      </CardBody>
    </Card>
  )
}
