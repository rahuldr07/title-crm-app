import { useState } from 'react'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { inBar } from '@/shared/ui/style'
import { Select } from '@/shared/ui/Controls'
import { Seg } from '@/shared/ui/Seg'
import { useUi } from '@/shared/ui/UiProvider'
import { AnnualReview } from './AnnualReview'
import { Profile, Trend } from './EmployeeParts'
import { bestOf, bestPeriodOf, feedbackOf, missingOf, nextStepOf, stepsOf } from './perfCoach'
import { evidenceOf, goalText, keysOf, labelOf, measuresOf, measureText, periodText, scoreOf, snapshotOf, standingOf, WORKFLOW, type Measure } from '@/domain/performance/perfModel'
import { BestCard, Facts, Fold, Plan, Scoring, SnapPill, TINT, followOf } from './PerfParts'
import { cn } from '@/shared/lib/cn'

const STAND = { good: 'good', focus: 'review', unavailable: 'pending' } as const
import { periodOf, PerfControls, type View } from './PerfControls'
import { inScope, rowsOf } from './TeamPerformance'
import type { Perf } from './usePerf'

export function EmployeePerformance({ perf, view, set, picked, pick, hikes, opened }: { perf: Perf; view: View; set: (v: View) => void; picked: string | undefined; pick: (id: string) => void; hikes: boolean; opened: boolean }) {
  const { openModal } = useUi()
  const [metric, setMetric] = useState<Measure>('qc')
  const [year, setYear] = useState(view.year)
  const period = periodOf(view)
  const members = inScope(perf, view)
  const rows = rowsOf(perf, view, members).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.id.localeCompare(b.id))
  const row = rows.find((x) => x.id === picked)
  const picker = rows.length ? (
    <Select label="Employee" className={inBar} options={[['', 'Select an employee'] as const, ...rows.map((x) => [x.id, x.m.n] as const)]} value={row?.id ?? ''} onChange={(id) => id && pick(id)} />
  ) : null
  if (!row) {
    return (
      <section aria-label="Employee performance">
        <PerfControls view={view} set={set} perf={perf} extra={picker} />
        <p className="my-3 rounded-card border border-(--wm-line2) bg-card px-3.5 py-3 text-13">{rows.length ? 'Choose an employee in the Employee filter to see their performance.' : 'No employees in this view.'}</p>
        <Scoring mode={view.mode} nm={perf.nm} />
      </section>
    )
  }
  const { m, r } = row
  const values = measuresOf(r)
  const keys = keysOf(r)
  const k = keys.includes(metric) ? metric : (keys[0] ?? 'time')
  const at = bestPeriodOf(view.mode, period, perf.months, perf.years, perf.today)
  const best = at ? bestOf(perf.record(m, view.mode, at), at) : null
  const when = view.mode === 'daily' ? fmtDate(parseIso(period)) : periodText(period)
  const state = snapshotOf(r)
  const score = scoreOf(r, view.mode)
  const next = nextStepOf(r, perf.nm)
  const fb = feedbackOf(r, perf.nm)
  const profile = () =>
    openModal({
      title: `${m.n} · Performance profile`,
      size: 'lg',
      body: <Profile perf={perf} m={m} view={view} best={best} />,
    })
  return (
    <section aria-label="Employee performance">
      <PerfControls view={view} set={set} perf={perf} extra={picker} />
      <Fold key={m.id} title={`Individual employee performance · ${m.n}`} open={opened}>
      <section className="my-1 grid min-w-0 gap-2.5" aria-label={`${m.n} performance analysis`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">{m.n}</h2>
            <p className="text-xs text-ink2">{`${perf.nm(m.stage)} · ${when}`}</p>
          </div>
          <Btn variant="outline" size="sm" onClick={profile}>Open profile</Btn>
        </div>
        <section className="rounded-card border border-(--wm-line2) bg-card p-3" aria-label="Selected period results">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-sm font-semibold">{when} results</h3>
            <SnapPill tone={state.tone}>{state.label}</SnapPill>
          </div>
          <Facts
            items={[
              ...(view.mode === 'daily' ? [] : [['Overall score', score === null ? 'Pending' : `${score.toFixed(1)} / 100`, undefined, state.tone] as const]),
              ['Assigned', r.assigned],
              ['Completed', r.completed],
              ['On time', values.time === null ? 'No data' : measureText('time', values.time), `${r.onTime} of ${r.timeEligible} measured`, standingOf('time', values.time) === 'good' ? 'good' : values.time === null ? 'pending' : 'review'],
            ]}
          />
        </section>
        <p className="text-xs text-ink2">{WORKFLOW[m.stage]?.(perf.nm)}</p>
        <div className="grid min-w-0 gap-2.5 @min-[40rem]:grid-cols-2">
        <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-2">
          {keys.map((key) => (
            <div key={key} className={cn('min-w-0 rounded-ctl border border-(--wm-line2) px-3 py-2.5', TINT[STAND[standingOf(key, values[key])]])}>
              <span className="block text-xs text-ink2">{labelOf(m.stage, key, perf.nm)}</span>
              <strong className="my-0.5 block text-xl">{measureText(key, values[key])}</strong>
              <span className="block text-xs text-ink2">{values[key] === null ? evidenceOf(key, r) : goalText(key)}</span>
            </div>
          ))}
        </div>
        <BestCard best={best} />
        </div>
        <div className="rounded-ctl bg-(--wm-tile) px-3 py-2.5 text-xs">
          <strong>{next.title}</strong>
          <p className="mt-1">{next.text}</p>
        </div>
        <Fold title="Trends and details">
          <div className="mb-2">
            <Seg label="Individual trend measure" options={keys.map((key) => [key, labelOf(m.stage, key, perf.nm)] as const)} value={k} onChange={setMetric} />
          </div>
          <Trend perf={perf} m={m} mode={view.mode} period={period} k={k} />
          <div className="mt-2.5 grid gap-2.5 @min-[34rem]:grid-cols-2">
            {[['What’s going well', fb.going, 'No metric has reached its target for this period.'], ['Where to focus', fb.focus, 'All measured metrics are within target.']].map(([title, lines, none]) => (
              <section key={title as string} className="min-w-0 rounded-card border border-(--wm-line2) p-3">
                <h3 className="mb-1.5 text-13 font-semibold">{title as string}</h3>
                <ul className="list-disc pl-4 text-xs">
                  {(lines as ReturnType<typeof feedbackOf>['going']).length
                    ? (lines as ReturnType<typeof feedbackOf>['going']).map((l) => (
                        <li key={l.label} className="mt-1">
                          <strong>{l.label}:</strong> {l.value ? `${l.value} · ` : ''}
                          {l.evidence}. {l.action ?? ''}
                        </li>
                      ))
                    : <li>{none as string}</li>}
                </ul>
              </section>
            ))}
          </div>
        </Fold>
      </section>
      <AnnualReview perf={perf} m={m} year={year} setYear={setYear} hikes={hikes} />
      {view.mode === 'monthly' ? (
        <Fold title="Improvement plan">
          <Plan who={`${m.n} · ${perf.nm(m.stage)}`} month={period} steps={stepsOf(r, perf.nm)} missing={missingOf(r, perf.nm)} follow={followOf(missingOf(r, perf.nm))} />
        </Fold>
      ) : null}
      </Fold>
      <Scoring mode={view.mode} nm={perf.nm} />
      <p className="bg-(--wm-soft) px-3.5 py-2.5 text-xs text-ink2">Performance from delivered orders and QC ratings · IST</p>
    </section>
  )
}
