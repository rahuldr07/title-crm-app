import { useState } from 'react'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { cn } from '@/shared/lib/cn'
import { Btn, Press } from '@/shared/ui/Button'
import { DataTable } from '@/shared/ui/DataTable'
import { useUi } from '@/shared/ui/UiProvider'
import { awardsOf, bestOf, bestPeriodOf, missingOf, stepsOf } from './perfCoach'
import { isClosed, keysOf, measuresOf, measureText, periodText, rankRows, RULES, scoreOf, snapshotOf, type PerfRecord } from '@/domain/performance/perfModel'
import { AwardTag, Bar, BestTag, Box, Fold, Plan, Scoring, SnapPill, followOf } from './PerfParts'
import { periodOf, PerfControls, type View } from './PerfControls'
import type { Member, Perf } from './usePerf'

const FIRST = 5

export interface Row {
  id: string
  m: Member
  r: PerfRecord
  score: number | null
  tie: number
}

export const rowsOf = (perf: Perf, view: View, members: readonly Member[]): Row[] =>
  members.map((m) => {
    const r = perf.record(m, view.mode, periodOf(view))
    const timing = measuresOf(r).time
    return { id: m.id, m, r, tie: r.completed, score: view.mode === 'daily' ? (timing === null ? null : Math.round(timing * 10) / 10) : scoreOf(r, view.mode) }
  })

export const inScope = (perf: Perf, view: View): Member[] => perf.members.filter((m) => !view.dept || m.stage === view.dept)

export function TeamPerformance({ perf, view, set, onOpen, admin }: { perf: Perf; view: View; set: (v: View) => void; onOpen: (id: string) => void; admin: boolean }) {
  const { openModal } = useUi()
  const [all, setAll] = useState(false)
  const period = periodOf(view)
  const byTiming = view.mode === 'daily'
  const rows = rowsOf(perf, view, inScope(perf, view))
  const ranked = rankRows(rows)
  const listed = [...ranked, ...rows.filter((x) => x.score === null).map((row) => ({ row, score: null, rank: null }))]
  const shown = all ? listed : listed.slice(0, FIRST)
  const company = view.mode === 'daily' ? [] : rankRows(rowsOf(perf, { ...view, dept: '' }, perf.members)).map((x) => ({ id: x.row.id, rank: x.rank, score: x.score, m: x.row.m }))
  const awards = awardsOf(company, period, view.mode, perf.today)
  const badgeAt = bestPeriodOf(view.mode, period, perf.months, perf.years, perf.today)
  const scope = view.dept ? perf.nm(view.dept) : 'All departments'
  const when = byTiming ? fmtDate(parseIso(period)) : periodText(period)
  const lowest = ranked.at(-1)?.score
  const coach = view.mode === 'monthly' && ranked.length > 1 && (ranked[0]?.score ?? 0) > (lowest ?? 0) ? ranked.filter((x) => x.score === lowest) : []
  const plan = (row: Row) =>
    openModal({
      title: 'Coaching plan',
      size: 'md',
      body: <Plan who={`${row.m.n} · ${perf.nm(row.m.stage)}`} month={period} steps={stepsOf(row.r, perf.nm)} missing={missingOf(row.r, perf.nm)} follow={followOf(missingOf(row.r, perf.nm))} />,
    })
  const leaders = company.filter((x) => x.rank === 1)
  const closed = isClosed(period, perf.today)
  const unit = view.mode === 'daily' ? 'day' : RULES[view.mode].unit
  return (
    <section aria-label="Team performance">
      <PerfControls view={view} set={set} perf={perf} />
      <div className={cn('my-3 grid items-start gap-3', view.mode === 'monthly' && '@min-[48rem]:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]')}>
        <Box className="overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-(--wm-line2) px-3.5 py-3">
            <div>
              <h2 className="text-sm font-semibold">{all || listed.length <= FIRST ? 'Employee rankings' : `Top ${FIRST} employees`}</h2>
              <p className="text-xs text-ink2">{`${scope} · ${when} · ${byTiming ? 'On-time rate' : 'Overall score'}`}</p>
            </div>
            <span className="rounded-xs bg-(--wm-tile) px-2 py-1 text-xs text-(--wm-tile-ink)">{shown.length < listed.length ? `${shown.length} of ${listed.length} employees` : `${listed.length} ${listed.length === 1 ? 'employee' : 'employees'}`}</span>
          </div>
          {shown.length ? (
            <ol>
              {shown.map(({ row, score, rank }) => {
                const m = measuresOf(row.r)
                const state = snapshotOf(row.r)
                const award = awards.get(row.id)
                const text = score === null ? 'Pending' : `${score.toFixed(1)}${byTiming ? '%' : ' / 100'}`
                const rated = keysOf(row.r).includes('qc') ? (row.m.stage === 'Search' ? perf.nm('Search QC') : perf.nm('Typing QC')) : null
                return (
                  <li key={row.id} className={cn('border-b border-(--wm-line2)', rank === 1 && 'bg-(--wm-tile)')}>
                    <Press
                      label={`Open ${row.m.n} performance details. ${perf.nm(row.m.stage)}. ${text}. ${state.label}.`}
                      className="grid min-h-12 w-full grid-cols-[1.75rem_minmax(7rem,1.35fr)_minmax(2.25rem,1fr)_minmax(5rem,.55fr)] items-center gap-2 px-3 py-2 text-left hover:bg-(--wm-soft)"
                      onClick={() => onOpen(row.id)}
                    >
                      <span className="text-xs font-semibold text-ink2">{rank === null ? '—' : `#${rank}`}</span>
                      <span className="min-w-0">
                        <strong className="block text-13 text-(--wm-tile-ink)">{row.m.n}</strong>
                        <span className="flex flex-wrap gap-x-2 text-xs text-ink2">
                          <span>{perf.nm(row.m.stage)}</span>
                          {rated ? <span>{m.qc === null ? `${rated} rating pending` : <><b>{measureText('qc', m.qc)}</b> · Rated by {rated}</>}</span> : null}
                          {!byTiming && m.time !== null ? <span>{measureText('time', m.time)} on time</span> : null}
                        </span>
                        {award ? <AwardTag award={award} /> : <BestTag best={badgeAt ? bestOf(perf.record(row.m, view.mode, badgeAt), badgeAt) : null} />}
                      </span>
                      <Bar pct={score ?? 0} strong={rank === 1} />
                      <span className="grid justify-items-end gap-1 text-right">
                        <strong className="text-13 whitespace-nowrap">{text}</strong>
                        <SnapPill tone={state.tone}>{state.label}</SnapPill>
                      </span>
                    </Press>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="px-3 py-2 text-xs text-ink2">No ranked employees for this period.</p>
          )}
          {shown.length ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <p className="text-xs text-ink2">Equal scores share a rank.</p>
              {listed.length > FIRST ? (
                <Btn variant="outline" size="sm" onClick={() => setAll(!all)}>
                  {all ? `Show top ${FIRST}` : `View all ${listed.length} employees`}
                </Btn>
              ) : null}
            </div>
          ) : null}
        </Box>
        {view.mode === 'monthly' ? (
          <Box>
            <div className="border-b border-(--wm-line2) px-3.5 py-3">
              <h3 className="text-sm font-semibold">Coaching priority</h3>
              <p className="text-xs text-ink2">Lowest eligible monthly score · {scope}</p>
            </div>
            {coach.length ? (
              coach.map(({ row, score }) => {
                const first = stepsOf(row.r, perf.nm)[0]
                return (
                  <div key={row.id} className="border-b border-(--wm-line2) px-3.5 py-3 last:border-b-0">
                    <div className="flex items-center justify-between gap-2">
                      <strong>{row.m.n}</strong>
                      <span className="rounded-xs bg-(--wm-tile) px-2 py-1 text-xs text-(--wm-tile-ink)">{score.toFixed(1)} / 100</span>
                    </div>
                    <p className="text-xs text-ink2">{perf.nm(row.m.stage)}</p>
                    <p className="my-1.5 text-xs">{first ? <><strong>First focus</strong> {first.label} · {first.value}</> : 'All measured targets are met. Review the metrics to maintain progress.'}</p>
                    <Btn variant="outline" size="sm" onClick={() => plan(row)}>Open improvement plan</Btn>
                  </div>
                )
              })
            ) : (
              <p className="px-3.5 py-2 text-xs text-ink2">{ranked.length < 2 ? 'At least two eligible scores are needed to identify a coaching priority.' : 'All eligible employees share the same score.'}</p>
            )}
          </Box>
        ) : null}
      </div>
      {!byTiming && admin ? (
        <Fold title="Company awards">
          <div className="flex items-start gap-3 rounded-ctl border border-(--wm-note-line) bg-(--wm-note) p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-(--wm-warn) text-(--wm-warn-ink)" aria-hidden>★</span>
            <div>
              <p className="text-xs font-semibold text-(--wm-note-ink)">
                {closed ? `${leaders.length > 1 ? 'Joint employees of the ' : 'Employee of the '}${unit}` : `Current ${view.mode === 'monthly' ? 'monthly' : 'yearly'} leader`} · Company-wide
              </p>
              <h3 className="text-sm font-semibold">{leaders.map((x) => `${x.m.n} · ${perf.nm(x.m.stage)}`).join(' / ') || 'No eligible employees yet'}</h3>
              <p className="text-xs text-ink2">{leaders[0] ? `${leaders[0].score.toFixed(1)} / 100 · ` : ''}{closed ? `Closed ${unit}` : 'Provisional standings · daily totals through the last closed workday'}</p>
            </div>
          </div>
        </Fold>
      ) : null}
      <Fold title="Full results">
        <DataTable
          noun="employees"
          frame={false}
          min={760}
          emptyText="No employees in this department."
          cols={[
            { l: 'Employee', w: 160, f: 0 },
            { l: 'Department', w: 120, f: 0 },
            { l: 'Assigned', w: 90, f: 0, num: true },
            { l: 'Completed', w: 100, f: 0, num: true },
            { l: 'QC rating', w: 100, f: 0, num: true },
            { l: 'Search error rate', w: 130, f: 0, num: true },
            { l: 'On-time rate', w: 110, f: 0, num: true },
            ...(view.mode === 'daily' ? [] : [{ l: `${RULES[view.mode].label} score`, num: true }]),
          ]}
          rows={rows.map((x) => {
            const m = measuresOf(x.r)
            const has = keysOf(x.r)
            return {
              id: x.id,
              onClick: () => onOpen(x.id),
              label: `Open ${x.m.n}`,
              c: [
                { v: x.m.n },
                { v: perf.nm(x.m.stage) },
                { v: x.r.assigned, mono: true },
                { v: x.r.completed, mono: true },
                { v: has.includes('qc') ? measureText('qc', m.qc) : 'N/A' },
                { v: has.includes('errors') ? measureText('errors', m.errors) : 'N/A' },
                { v: measureText('time', m.time) },
                ...(view.mode === 'daily' ? [] : [{ v: x.score === null ? 'Insufficient data' : `${x.score.toFixed(1)} / 100`, sort: x.score ?? -1 }]),
              ],
            }
          })}
        />
      </Fold>
      <Scoring mode={view.mode} nm={perf.nm} />
      <p className="rounded-b-card bg-(--wm-soft) px-3.5 py-2.5 text-xs text-ink2">Performance from delivered orders and QC ratings · IST</p>
    </section>
  )
}
