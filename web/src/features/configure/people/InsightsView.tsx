import type { ReactNode } from 'react'
import { PERIODS, type Period } from '@/domain/stats/profile'
import { Banner, Empty } from '@/shared/ui/Banner'
import { ColumnChart } from '@/shared/ui/BarCharts'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { Seg } from '@/shared/ui/Seg'
import { SkeletonValue } from '@/shared/ui/Skeleton'
import type { Insights } from './profileHub'

const GRID = 'grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[1081px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]'

const PAIR = 'grid grid-cols-[minmax(0,1fr)] items-stretch gap-(--stack) min-[1081px]:grid-cols-2'

const UNIT: Record<Period, string> = {
  week: 'day',
  month: 'week',
  half: 'month',
}

export function InsightsView({ title, period, onPeriod, data, side, aside }: { title: string; period: Period; onPeriod: (p: Period) => void; data: Insights; side?: ReactNode; aside?: ReactNode }) {
  const { tiles, output, quality, pending, failed } = data
  const charts =
    output || quality ? (
      <Card>
        {output ? (
          <>
            <CardHead title={`Output by ${UNIT[period]}`} />
            <CardBody>
              <ColumnChart
                label={`Stages finished by ${UNIT[period]}, against the daily target times the days present`}
                series={[
                  { name: 'Finished', tone: 'accent' },
                  { name: 'Daily target × days', tone: 'rest' },
                ]}
                groups={output}
              />
            </CardBody>
          </>
        ) : null}
        {quality ? (
          <>
            <CardHead title="Quality, last 6 months" />
            <CardBody>
              {quality.length ? (
                <>
                  <ColumnChart short label="Average score per month from QC, out of 5" series={[{ name: 'Average score', tone: 'accent' }]} groups={quality} format={(v) => v.toFixed(1)} />
                  <Note top={6}>Average score per month from QC, out of 5. Months with no checks are left out.</Note>
                </>
              ) : (
                <Note margin={0}>Nothing was checked in the last six months.</Note>
              )}
            </CardBody>
          </>
        ) : null}
      </Card>
    ) : null
  const recent = data.recent ? <RecentCard rows={data.recent} /> : null
  return (
    <section aria-labelledby="profile-doing" className="grid gap-(--stack)">
      <SectionHead id="profile-doing" action={<Seg label="Period" value={period} onChange={onPeriod} options={PERIODS} />}>
        {title}
      </SectionHead>
      {failed ? (
        <Banner tone="danger" title={failed} margin={0}>
          Reload to try again.
        </Banner>
      ) : null}
      {data.refused ? <Note margin={0}>{data.refused}</Note> : null}
      {tiles.length ? (
        <Kpis label={title}>
          {tiles.map((t) => (
            <Kpi key={t.title} title={t.title} value={pending ? <SkeletonValue /> : t.value} detail={pending ? undefined : t.detail} />
          ))}
        </Kpis>
      ) : null}
      {(side || aside) && (charts || recent) ? (
        <>
          <div className={charts ? GRID : PAIR}>
            {charts}
            {side}
          </div>
          <div className={recent ? GRID : PAIR}>
            {recent}
            {aside}
          </div>
        </>
      ) : (
        <div className={PAIR}>
          {charts}
          {recent}
          {side}
          {aside}
        </div>
      )}
    </section>
  )
}

function RecentCard({ rows }: { rows: NonNullable<Insights['recent']> }) {
  return (
    <Card>
      <CardHead title="Recently finished" actions={<span className="text-13 text-ink2">Scores from QC</span>} />
      {rows.length ? (
        <List bare>
          {rows.map((r) => (
            <ListItem
              key={r.id}
              title={`${r.order} · ${r.stage}`}
              detail={r.when}
              right={
                r.score === null ? <span className="text-13 text-ink2">Not rated</span> : <Chip kind={r.defect ? 'r' : r.score === 5 ? 'v' : 'n'}>{`${r.score}${r.defect ? ' · defect' : ''}`}</Chip>
              }
            />
          ))}
        </List>
      ) : (
        <Empty icon="○">Nothing finished in the last six months.</Empty>
      )}
    </Card>
  )
}
