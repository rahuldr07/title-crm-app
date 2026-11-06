import { useStageName } from '@/domain/company/naming'
import { useMemo, useState } from 'react'
import { useGo, useMayOpen } from '@/shared/hooks/useGo'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { DataTable } from '@/shared/ui/DataTable'
import { SectionHead } from '@/shared/ui/PageHead'
import { Seg } from '@/shared/ui/Tabs'
import { qualityCsv } from '@/features/insight/reports/reportCsv'
import { useReportExport } from '@/features/insight/reports/reportExport'
import { FocusKpis } from '@/features/insight/reports/FocusKpis'
import { inRange, resolveRange, type RangeState } from '@/shared/lib/range'
import { median } from '@/shared/lib/stats'
import { averageText, ratedPeople, stageWorkOf } from '@/domain/quality/quality'
import { standing } from '@/domain/quality/standing'
import { ServerQuality } from './ServerQuality'
import { useOrderBook } from '@/domain/orders/orderBook'
import { QcTeamFocus } from './QcTeamFocus'
import { QcStaffDetail } from './QcStaffDetail'
import type { Delivery } from '@/data/deliveries'
import type { QcEntry } from '@/data/quality'
import { useStaff } from '@/domain/people/roster'
import { QcScoringConfig } from './QcScoringConfig'
import { ReportLoading } from '@/features/insight/reports/ReportLoading'
import { rangeCoverage, teamSummary, weakDepartments } from './qcStats'
import { Note } from '@/shared/ui/Layout'
import { ratioText } from '@/shared/lib/format'

export function Quality({
  deliveries,
  log,
  loading,
  range,
  onRange,
}: {
  deliveries: Delivery[]
  log: QcEntry[]
  loading: boolean
  range: RangeState
  onRange: (next: RangeState) => void
}) {
  const [sub, setSub] = useState<'The scores' | 'How scoring works'>('The scores')
  const server = useOrderBook().server

  return (
    <>
      <Seg
        label="Quality view"
        style={{ marginBottom: 18 }}
        value={sub}
        onChange={setSub}
        options={(['The scores', 'How scoring works'] as const).map((x) => [x, x] as const)}
      />
      {sub === 'How scoring works' ? (
        <QcScoringConfig coverage={server || loading ? undefined : rangeCoverage(deliveries, log, range)} />
      ) : server ? (
        <ServerQuality />
      ) : (
        <Scores
          deliveries={deliveries}
          log={log}
          loading={loading}
          range={range}
          onRange={onRange}
          onOpenRules={() => setSub('How scoring works')}
        />
      )}
    </>
  )
}

function Scores({
  deliveries,
  log,
  loading,
  range,
  onRange,
  onOpenRules,
}: {
  deliveries: Delivery[]
  log: QcEntry[]
  loading: boolean
  range: RangeState
  onRange: (next: RangeState) => void
  onOpenRules: () => void
}) {
  const everyone = useStaff()
  const navigate = useGo()
  const stageName = useStageName()
  const [focus, setFocus] = useState('all')
  const [person, setPerson] = useState<string | null>(null)

  const toBudgets = () => navigate({ to: '/company', search: { tab: 'Turnaround & SLA' } })
  const mayOpenCompany = useMayOpen('company')

  const r = resolveRange(range)
  const dels = useMemo(() => deliveries.filter((x) => inRange(x.d, r)), [deliveries, r])
  const rows = useMemo(() => log.filter((x) => inRange(x.d, r)), [log, r])
  useReportExport(() => qualityCsv(rows))

  const { opportunities, cover, overall, defects, spread } = teamSummary(dels, rows)

  const tw = useMemo(() => stageWorkOf(dels), [dels])
  const people = useMemo(() => ratedPeople(rows, tw), [rows, tw])
  const twp = Object.values(tw.people)

  if (loading) {
    return (
      <>
        <ReportLoading
          banner
          titles={['Delivered', 'Rated', 'Average score', 'Defects logged']}
          detailLines={2}
          lines={24}
          height="h-[993px]"
        />
      </>
    )
  }

  if (!dels.length) {
    return (
      <>
        <Card>
          <Empty
            icon="★"
            action={
              <Btn size="sm" onClick={() => onRange({ preset: '30' })}>
                Back to the last 30 days
              </Btn>
            }
          >
            No deliveries in this range, so there is nothing to score.
          </Empty>
        </Card>
      </>
    )
  }

  const qlo = people.length ? Math.min(...people.map((p) => p.o)) : 0
  const qhi = people.length ? Math.max(...people.map((p) => p.o)) : 0
  const vs = people.filter((p) => p.tw).map((p) => p.tw!.vsPeers)
  const outliers = people.filter((p) => p.tw && p.tw.vsPeers < -5)
  const weak = weakDepartments(tw)
  const [weakest] = weak
  const stageTotal = twp.reduce((a, x) => a + x.c, 0)

  if (person) {
    return (
      <>
        <QcStaffDetail
          name={person}
          rows={rows}
          range={r}
          teamAvg={overall}
          people={people}
          tw={tw}
          onBack={() => setPerson(null)}
        />
      </>
    )
  }

  const evenScores = spread <= 2
  return (
    <>
      <Banner
        tone="warning"
        title={
          weakest
            ? weak.map(([k, v]) => `${stageName(k)} is missed by everyone ${100 - v.rate}% of the time`).join(' · ')
            : evenScores
              ? 'These scores are not separating anyone'
              : 'Coverage is the weak point, not the scale'
        }
        action={
          weakest && mayOpenCompany ? (
            <Btn variant="outline" size="sm" onClick={toBudgets}>
              Stage budgets
            </Btn>
          ) : undefined
        }
      >
        {weakest ? (
          <div>
            A miss rate the whole department shares points at the budget or the staffing, not the people. Widen{' '}
            {stageName(weakest[0])}'s share of the clock, or put more people in it.
          </div>
        ) : null}
        <div className={weakest ? 'mt-1 text-13' : undefined}>
          {cover}% of the work in this range was rated, averaging {averageText(overall)} out of 5
          {evenScores ? ' with almost no spread, so the scores rank nobody' : ''}. Making a rating mandatory before
          delivery raises coverage.
        </div>
      </Banner>

      <FocusKpis
        focus={focus}
        onFocus={setFocus}
        cards={[
          {
            key: 'delivered',
            title: 'Delivered',
            value: dels.length.toLocaleString(),
            detail: r.label,
            count: dels.length,
          },
          {
            key: 'unrated',
            title: 'Rated',
            value: <span className={cover < 90 ? 'text-warning-strong' : 'text-success-strong'}>{cover}%</span>,
            tone: cover < 90 ? 'warn' : undefined,
            detail: `${rows.length.toLocaleString()} of ${opportunities.toLocaleString()} checks`,
            count: rows.length,
          },
          {
            key: 'spread',
            title: 'Average score',
            value: <span className={evenScores ? 'text-warning-strong' : ''}>{averageText(overall)}</span>,
            detail: evenScores ? 'no spread' : `${spread} distinct levels`,
            count: rows.length,
          },
          {
            key: 'defects',
            title: 'Defects logged',
            value: defects.length,
            tone: defects.length ? 'bad' : undefined,
            detail: 'a 3 or below on any criterion',
            count: defects.length,
          },
        ]}
      />

      {focus !== 'all' ? (
        <QcTeamFocus
          focus={focus}
          dels={dels}
          rows={rows}
          defects={defects}
          range={r}
          people={people}
          overall={overall}
          onBack={() => setFocus('all')}
          onOpenPerson={setPerson}
          onOpenRules={onOpenRules}
        />
      ) : null}

      {focus === 'all' ? (
        <>
          <SectionHead>By person</SectionHead>
          <Note bottom={10}>
            {people.length} rated in this range. Open a row for their ratings, reasons and time against budget.
          </Note>
          <DataTable
            noun="people"
            min={860}
            paged={false}
            cols={[
              { l: 'Staff', w: 190, f: 0 },
              { l: 'Rated', w: 80, f: 0, num: true },
              { l: 'Defects', w: 90, f: 0, num: true },
              { l: 'Quality', w: 90, f: 0, num: true },
              { l: 'Stages', w: 90, f: 0, num: true },
              { l: 'On budget', w: 120, f: 0, num: true },
              { l: 'vs budget', w: 110, f: 0, num: true },
              { l: 'Standing' },
            ]}
            rows={people.map((p) => {
              const t = p.tw
              const sd = t && overall !== null ? standing(p.o, p.c, t, overall) : null
              return {
                id: p.n,
                label: `Open ${p.n}`,
                onClick: () => setPerson(p.n),
                c: [
                  {
                    raw: (
                      <>
                        <b>{p.n}</b>
                        {everyone.some((x) => x.n === p.n) ? null : (
                          <>
                            {' '}
                            <Chip kind="n">no longer here</Chip>
                          </>
                        )}
                      </>
                    ),
                    sort: p.n,
                  },
                  { v: p.c, mono: true },
                  { v: p.def || '—', mono: true, tone: p.def ? 'warn' : undefined, sort: p.def },
                  { v: p.o.toFixed(2), mono: true, sort: p.o },
                  { v: t ? t.c : '—', mono: true, sort: t?.c },
                  {
                    v: t ? `${t.onBudget}%` : '—',
                    s: t ? `peers ${t.expected}%` : undefined,
                    mono: true,
                    tone: t ? (t.vsPeers >= -5 ? 'ok' : t.vsPeers >= -15 ? 'warn' : 'bad') : undefined,
                    sort: t?.vsPeers,
                  },
                  { v: t ? ratioText(t.ratio) : '—', mono: true, tone: t && t.ratio > 1 ? 'warn' : undefined, sort: t?.ratio },
                  sd ? { v: sd[0], chip: sd[1] } : { v: '—' },
                ],
              }
            })}
            footer={[
              <b key="n">Everyone</b>,
              rows.length,
              defects.length,
              averageText(overall),
              stageTotal,
              stageTotal ? `${Math.round(((stageTotal - twp.reduce((a, x) => a + x.over, 0)) / stageTotal) * 100)}%` : '—',
              ratioText(median(twp.map((x) => x.ratio))),
              '',
            ]}
            emptyText="Nobody was rated in this range. Pick a longer range above, or rate stages from an order's QC tab."
          />

          {people.length ? (
            <Note top={12}>
              Quality runs {qlo.toFixed(2)} to {qhi.toFixed(2)}, a spread of {(qhi - qlo).toFixed(2)}. Against peers on
              the same stages, hit rates run {Math.min(...vs)} to +{Math.max(...vs)} points, and{' '}
              {outliers.length
                ? `${outliers.map((p) => p.n).join(' and ')} sit${outliers.length === 1 ? 's' : ''} meaningfully below.`
                : 'nobody sits meaningfully below.'}{' '}
              How scoring works explains why on-budget is read against peers.
            </Note>
          ) : null}
        </>
      ) : null}
    </>
  )
}
