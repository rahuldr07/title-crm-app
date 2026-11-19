import { useState } from 'react'
import { useOrders } from '@/domain/orders/orders'
import { dayLoadOf } from '@/domain/orders/dayLoad'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { focusSection } from '@/shared/ui/focus'
import { RangeBar } from '@/shared/ui/RangeBar'
import { Loading, Skeleton, SkeletonLines, SkeletonText, SkeletonValue } from '@/shared/ui/Skeleton'
import { useBudgetHelp } from '@/shared/hooks/useBudgetHelp'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { qcAverage, reasonCounts } from '@/domain/quality/quality'
import { scoreText } from '@/domain/quality/quality.map'
import { useWorkflow } from '@/domain/company/workflow'
import { useQcRules } from '@/domain/quality/qcRules'
import { DEFAULT_RANGE, inRange, resolveRange, type RangeState } from '@/shared/lib/range'
import { useDeliveries } from '@/shared/hooks/useDeliveries'
import { useQcLog } from '@/shared/hooks/useQcLog'
import { useStageWork } from '@/shared/hooks/useStageWork'
import { useStaff } from '@/domain/people/roster'
import { ChecksDetail } from './PerformanceDetails'
import { HabitCards } from './HabitCards'
import { OneOffs } from './OneOffs'
import { ScoreCard } from './ScoreCard'
import { TimingCard } from './TimingCard'
import { DepartmentFaults } from './DepartmentFaults'
import { WeekCard } from './WeekCard'
import { finishedThisWeek, lostPoints, weeklyAverages } from './weekly'
import { scoreSpread } from './performance'
import { Note } from '@/shared/ui/Layout'
import { ColumnChart } from '@/shared/ui/BarCharts'
import { TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'

export function Doing() {
  const everyone = useStaff()
  const { me, can } = useSession()
  const { scale } = useWorkflow()
  const { openModal } = useUi()
  const budgetHelp = useBudgetHelp()
  const qcLog = useQcLog()
  const orders = useOrders()
  const history = useDeliveries()
  const [rangeState, setRangeState] = useState<RangeState>(DEFAULT_RANGE)

  const range = resolveRange(rangeState)
  const log = qcLog.data ?? []
  const rows = log.filter((x) => x.onName === me.n && inRange(x.d, range))
  const loading = qcLog.isPending || history.isPending
  const stageWork = useStageWork(range)

  const allowed = useQcRules().find((r) => r.k === 'see')?.on ?? false

  if (!allowed) {
    return (
      <Card padded className="max-w-155">
        <Banner tone="warning" title="Ratings are not shown to the person rated on this account" margin={0}>
          That is a company setting, not something about you. An admin turns it on under <b>Settings → QC scoring</b>, the rule
          “Scores are visible to the person rated”.
        </Banner>
        <Note top={12}>
          Measuring someone against something they cannot see is the fastest way to make a quality score resented rather than useful — worth
          saying to whoever owns that setting.
        </Note>
      </Card>
    )
  }

  const below = rows.filter((x) => x.score < 5)
  const clean = rows.length - below.length
  const ranked = reasonCounts(below)
  const habits = ranked.filter(([, n]) => n > 1)
  const oneOffs = ranked.filter(([, n]) => n === 1)
  const mineAvg = qcAverage(rows)

  const weeks = weeklyAverages(rows, range.from, range.to)
  const chartedWeeks = weeks.filter((w) => w.avg !== null).length

  const t = stageWork.people[me.n] ?? null

  const half = new Date((range.from.getTime() + range.to.getTime()) / 2)
  const recent = below.filter((x) => x.d >= half)
  const older = below.filter((x) => x.d < half)

  const spread = scoreSpread(log)

  const showChecks = (kind: 'all' | 'clean') => {
    const list = kind === 'clean' ? rows.filter((x) => x.score === 5) : rows
    openModal({
      title: kind === 'clean' ? `Nothing raised — ${list.length}` : `Every check — ${list.length} · ${range.label}`,
      body: <ChecksDetail list={list} />,
    })
  }

  const dept = me.dep[0]
  const deptTop = dept
    ? reasonCounts(log.filter((x) => inRange(x.d, range) && everyone.some((s) => s.n === x.onName && s.dep.includes(dept)))).slice(0, 4)
    : []

  const empty = !loading && !rows.length

  return (
    <>
      <div className="mb-(--stack)">
        <Kpis>
          <Kpi
            title="Your score"
            icon="star"
            value={qcLog.isPending ? <SkeletonValue /> : mineAvg !== null ? <span className="text-success-text">{scoreText(mineAvg, scale)}</span> : '—'}
            detail={
              qcLog.isPending ? (
                <SkeletonText className="w-4/5" />
              ) : mineAvg === null || !spread ? (
                'out of 5'
              ) : mineAvg < spread.lo ? (
                'out of 5 — just below the usual range here'
              ) : mineAvg > spread.hi ? (
                'out of 5 — at the top of the range here'
              ) : (
                'out of 5 — in line with everyone here'
              )
            }
            hint={spread ? `Everyone here averages ${spread.lo.toFixed(1)} to ${spread.hi.toFixed(1)} across the full log` : 'The average of every rating in range'}
            onClick={() => showChecks('all')}
          />
          <Kpi
            title="Checked"
            icon="eye"
            value={qcLog.isPending ? <SkeletonValue /> : rows.length}
            detail="pieces of your work a colleague reviewed"
            hint="Every check in range"
            onClick={() => showChecks('all')}
          />
          <Kpi
            title="No issues"
            icon="shield"
            value={qcLog.isPending ? <SkeletonValue /> : <span className={clean ? 'text-success-text' : undefined}>{clean}</span>}
            detail={
              qcLog.isPending ? <SkeletonText className="w-4/5" /> : rows.length ? `${Math.round((clean / rows.length) * 100)}% of the checks` : 'nothing checked yet'
            }
            hint="The ones with nothing raised"
            onClick={() => showChecks('clean')}
          />
          <Kpi
            title="On time"
            icon="clock"
            value={history.isPending ? <SkeletonValue /> : t ? `${t.onBudget}%` : '—'}
            tone={t && t.vsPeers < -5 ? 'warn' : undefined}
            detail={
              history.isPending ? (
                <SkeletonText className="w-4/5" />
              ) : t ? (
                `of your work — ${t.onBudget - t.expected >= 0 ? '+' : '−'}${Math.abs(t.onBudget - t.expected)} pts against others doing the same (${t.expected}%)`
              ) : (
                'no timed work in range'
              )
            }
            hint="How often you finish inside the time allowed for the stage"
            onClick={can('assign') && dept ? () => focusSection('mfDept') : budgetHelp}
          />
        </Kpis>
      </div>

      <RangeBar id="mf" value={rangeState} onChange={setRangeState} zone={TZ2} />

      {loading ? (
        <Loading>
          <Card padded top={16}>
            <Skeleton className="h-[178px] rounded-xs" />
          </Card>
          <div className="mt-4.5 grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[821px]:grid-cols-2">
            <Card padded>
              <SkeletonLines lines={7} className="h-[235px]" />
            </Card>
            <Card padded>
              <SkeletonLines lines={7} className="h-[235px]" />
            </Card>
          </div>
        </Loading>
      ) : (
        <>
          {empty ? (
            <Card top={16}>
              <Empty icon="○">
                None of your work was checked in this period ({range.label}). Your score, marks lost and repeats show here once a colleague
                reviews your work. Widen the range above to look further back.
              </Empty>
            </Card>
          ) : (
            <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[821px]:grid-cols-2">
              <Card>
                <CardHead title="Marks lost, week by week" />
                <CardBody>
                  {chartedWeeks > 1 ? (
                    <>
                      <ColumnChart
                        short
                        label="Marks you lost in checks, by week ending"
                        series={[{ name: 'Marks lost', tone: 'amber' }]}
                        groups={lostPoints(weeks).flatMap((p) => (p.value === null ? [] : [{ x: p.tick, values: [p.value] }]))}
                      />
                      <Note top={6}>Lower is better. Weeks with no checks are left out.</Note>
                    </>
                  ) : (
                    <Note margin={0}>Not enough checks spread across separate weeks yet to show a trend — widen the range.</Note>
                  )}
                </CardBody>
              </Card>
              <ScoreCard scores={rows.map((x) => x.score)} />
            </div>
          )}

          <div className="mt-4.5 grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[821px]:grid-cols-2">
            <WeekCard today={dayLoadOf(me, orders)} days={finishedThisWeek(me, orders, now())} />
            <TimingCard t={t} />
          </div>

          {empty ? null : (
            <>
              <HabitCards habits={habits} below={below} recent={recent} older={older} checked={rows.length} rangeLabel={range.label} />
              {oneOffs.length ? <OneOffs oneOffs={oneOffs} below={below} /> : null}
              {can('assign') && dept ? <DepartmentFaults dept={dept} top={deptTop} /> : null}
            </>
          )}
        </>
      )}
    </>
  )
}
