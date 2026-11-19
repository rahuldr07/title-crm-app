import { useStageName } from '@/domain/company/naming'
import { useMemo, useState } from 'react'
import { useGo, useMayOpen } from '@/shared/hooks/useGo'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { BarList, Legend } from '@/shared/ui/BarCharts'
import { Chip } from '@/shared/ui/Chip'
import { DataTable } from '@/shared/ui/DataTable'
import { SectionHead } from '@/shared/ui/PageHead'
import { qualityCsv } from '@/features/insight/reports/reportCsv'
import { useReportExport } from '@/features/insight/reports/reportExport'
import { FocusKpis } from '@/features/insight/reports/FocusKpis'
import { inRange, resolveRange, type RangeState } from '@/shared/lib/range'
import { median } from '@/shared/lib/stats'
import { ratedPeople, stageWorkOf } from '@/domain/quality/quality'
import { scoreText } from '@/domain/quality/quality.map'
import { useWorkflow } from '@/domain/company/workflow'
import { standing } from '@/domain/quality/standing'
import { ServerQuality } from './ServerQuality'
import { useOrderBook } from '@/domain/orders/orderBook'
import { QcTeamFocus } from './QcTeamFocus'
import { QcStaffDetail } from './QcStaffDetail'
import type { Delivery } from '@/data/deliveries'
import type { QcEntry } from '@/data/quality'
import { useStaff } from '@/domain/people/roster'
import { ReportLoading } from '@/features/insight/reports/ReportLoading'
import { checkAverages, outlierNote, teamSummary, weakDepartments } from './qcStats'
import { Inline, Note } from '@/shared/ui/Layout'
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
  const server = useOrderBook().server
  const navigate = useGo()
  const toRules = () => navigate({ to: '/settings/$section', params: { section: 'qc' } })

  return (
    <>
      <Inline className="mb-3 justify-end">
        <LinkButton onClick={toRules}>Scoring rules</LinkButton>
      </Inline>
      {server ? <ServerQuality /> : <Scores deliveries={deliveries} log={log} loading={loading} range={range} onRange={onRange} onOpenRules={toRules} />}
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
  const { scale } = useWorkflow()
  const [focus, setFocus] = useState('all')
  const [person, setPerson] = useState<string | null>(null)

  const toBudgets = () => navigate({ to: '/settings/$section', params: { section: 'turnaround' } })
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
            The whole department misses it, so widen {stageName(weakest[0])}'s share of the clock or staff it.
          </div>
        ) : null}
        {weakest ? null : <div>Requiring a rating before delivery raises coverage.</div>}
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
            value: <span className={cover < 90 ? 'text-warning-text' : 'text-success-text'}>{cover}%</span>,
            tone: cover < 90 ? 'warn' : undefined,
            detail: `${rows.length.toLocaleString()} of ${opportunities.toLocaleString()} checks`,
            count: rows.length,
          },
          {
            key: 'spread',
            title: 'Average score',
            value: <span className={evenScores ? 'text-warning-text' : ''}>{scoreText(overall, scale)}</span>,
            detail: evenScores ? 'no spread' : `${spread} distinct levels`,
            count: rows.length,
          },
          {
            key: 'defects',
            title: 'Defects logged',
            value: defects.length,
            tone: defects.length ? 'bad' : undefined,
            detail: 'a score of 3 or below',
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
          {rows.length ? (
            <Card top={18}>
              <CardHead title="Average rating by what QC checks" actions={<Legend items={[{ name: 'Average, out of 5', tone: 'accent' }]} />} />
              <CardBody>
                <BarList
                  label={`Average rating by what QC checks, ${r.label}`}
                  max={5}
                  rows={checkAverages(rows).map((x) => ({ id: x.key, label: x.name, segs: [{ tone: 'accent', value: x.avg }], value: (Math.floor(x.avg * 10) / 10).toFixed(1), valueSub: 'of 5' }))}
                />
              </CardBody>
            </Card>
          ) : null}
          <SectionHead>By person</SectionHead>
          <DataTable
            noun="people"
            min={860}
            paged={false}
            cols={[
              { l: 'Staff', w: 190, f: 0 },
              { l: 'Rated', w: 80, f: 0, num: true },
              { l: 'Defects', w: 90, f: 0, num: true },
              { l: 'Score', w: 130, f: 0, num: true },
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
                  { v: scoreText(p.o, scale), mono: true, sort: p.o },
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
              scoreText(overall, scale),
              stageTotal,
              stageTotal ? `${Math.round(((stageTotal - twp.reduce((a, x) => a + x.over, 0)) / stageTotal) * 100)}%` : '—',
              ratioText(median(twp.map((x) => x.ratio))),
              '',
            ]}
            emptyText="Nobody was rated in this range. Pick a longer range above, or rate stages from an order's QC tab."
          />

          {people.length ? (
            <Note top={12}>
              Against peers on the same stages, {outlierNote(people)}
            </Note>
          ) : null}
        </>
      ) : null}
    </>
  )
}
