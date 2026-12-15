import { fmtDate, parseIso, MONTHS } from '@/shared/lib/format'
import { cn } from '@/shared/lib/cn'
import { Btn } from '@/shared/ui/Button'
import { DataTable } from '@/shared/ui/DataTable'
import { awardsOf, bestOf, reportsOf, type Award } from './perfCoach'
import { goalText, isClosed, rankRows, keysOf, labelOf, measuresOf, measureText, periodText, RULES, scoreOf, TARGET, type Measure, type Mode, type PerfRecord } from '@/domain/performance/perfModel'
import { AwardTag, BestCard, Facts, Fold } from './PerfParts'
import { rowsOf } from './TeamPerformance'
import type { View } from './PerfControls'
import { markRead, useRead, type Member, type Perf } from './usePerf'

const dayText = (key: string) => fmtDate(parseIso(key))

const shortOf = (mode: Mode, key: string) =>
  mode === 'daily' ? `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1] ?? ''}` : mode === 'monthly' ? `${MONTHS[Number(key.slice(5, 7)) - 1] ?? ''} ${key.slice(2, 4)}` : key

export function Trend({ perf, m, mode, period, k }: { perf: Perf; m: Member; mode: Mode; period: string; k: Measure }) {
  const periods = mode === 'daily' ? perf.days.filter((d) => d <= period).slice(-10) : (mode === 'monthly' ? perf.months : perf.years).filter((p) => p <= period).slice(0, 12).reverse()
  const points = periods.map((p) => ({ p, label: mode === 'daily' ? dayText(p) : periodText(p), v: measuresOf(perf.record(m, mode, p))[k] }))
  const top = Math.max(0, ...points.map((x) => x.v ?? 0))
  const max = k === 'qc' ? 5 : k === 'time' ? 100 : Math.max(5, Math.ceil(top / 5) * 5)
  const axis = (v: number) => (k === 'qc' ? String(Number(v.toFixed(2))) : `${Number(v.toFixed(1))}%`)
  const title = `${labelOf(m.stage, k, perf.nm)} over time`
  return (
    <section className="min-w-0 rounded-card border border-(--wm-line2) p-3" aria-label={title}>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="text-xs text-ink2">{`${m.n} · ${mode === 'daily' ? 'Up to 10 recorded workdays' : mode === 'monthly' ? 'Up to 12 months' : 'Yearly totals'} · ${goalText(k)}`}</p>
      <div className="overflow-x-auto py-1.5">
        <div className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-1" style={{ minWidth: `${points.length * 47 + 39}px` }} role="img" aria-label={`${title}. Values are in the chart data below.`}>
          <div className="flex h-36 flex-col justify-between text-right text-xs text-ink2" aria-hidden>
            {[1, 0.75, 0.5, 0.25, 0].map((f) => <span key={f}>{axis(max * f)}</span>)}
          </div>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(39px, 1fr))` }} aria-hidden>
            {points.map((x) => (
              <div key={x.p} className="flex min-w-0 flex-col text-center" title={`${x.label} · ${measureText(k, x.v)}`}>
                <div className="relative flex h-36 items-end justify-center border-b border-(--wm-line2)">
                  <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink2" style={{ bottom: `${(TARGET[k] / max) * 100}%` }} />
                  {x.v === null ? null : <div className={cn('relative w-6 max-w-[65%] rounded-t-xs', x.p === period ? 'bg-(--wm-done)' : 'bg-(--wm-h12)')} style={{ height: `max(2px, ${(x.v / max) * 100}%)` }} />}
                </div>
                <span className="py-1 text-xs whitespace-nowrap text-ink2">{shortOf(mode, x.p)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-2.5 text-xs text-ink2">
        <span><i className="inline-block w-3 border-t border-dashed border-ink2 align-middle" /> Target</span>
        <span>Dark blue marks the selected period</span>
        <span>Blank bars mean no data</span>
      </div>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer">Chart data</summary>
        <DataTable
          noun="periods"
          paged={false}
          serial={false}
          frame={false}
          features={{ menu: false, resize: false, keys: false }}
          emptyText="No periods with data yet."
          cols={[{ l: 'Period' }, { l: labelOf(m.stage, k, perf.nm), num: true }]}
          rows={points.map((x) => ({ id: x.p, c: [{ v: x.label }, { v: measureText(k, x.v) }] }))}
        />
      </details>
    </section>
  )
}

function RecordCard({ title, label, r, nm }: { title: string; label: string; r: PerfRecord; nm: Perf['nm'] }) {
  const m = measuresOf(r)
  return (
    <section className="rounded-ctl border border-(--wm-line2) p-2.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="text-xs text-ink2">{label}</p>
      <Facts items={[['Assigned', r.assigned], ['Completed', r.completed], ['On time', r.onTime], ['Unfinished', r.assigned - r.completed]]} />
      <Facts items={keysOf(r).map((k) => [labelOf(r.stage, k, nm), measureText(k, m[k])] as [string, string])} />
      <p className="mt-1.5 text-xs text-ink2">{r.assigned ? `${Math.round((100 * r.completed) / r.assigned)}% completed · ${r.excused} external blockers excluded from award scoring` : 'No assignments recorded for this period.'}</p>
    </section>
  )
}

const awardFor = (perf: Perf, id: string, mode: Mode, period: string): Award | undefined =>
  awardsOf(
    rankRows(rowsOf(perf, { mode, day: period, month: period, year: period, dept: '' }, perf.members)).map((x) => ({ id: x.row.id, rank: x.rank, score: x.score })),
    period,
    mode,
    perf.today,
  ).get(id)

export function Profile({ perf, m, view, best }: { perf: Perf; m: Member; view: View; best: ReturnType<typeof bestOf> }) {
  const read = useRead()
  const worked = [...(perf.book.get(m.id) ?? [])].filter(([, r]) => r.assigned > 0).map(([d]) => d).sort()
  const reports = reportsOf(m.id, worked, perf.months, perf.years, perf.today)
  const seen: [string, Mode][] = [[view.month, 'monthly'], [view.year, 'yearly'], ...reports.filter((x) => x.mode !== 'daily').map((x) => [x.period, x.mode] as [string, Mode])]
  const badges = [...new Map(seen)]
    .flatMap(([p, mode]) => {
      const a = awardFor(perf, m.id, mode, p)
      return a ? [a] : []
    })
    .sort((a, b) => b.period.localeCompare(a.period))
  const summary = (mode: 'monthly' | 'yearly', p: string) => {
    const r = perf.record(m, mode, p)
    const s = scoreOf(r, mode)
    return <RecordCard key={mode} title={`${RULES[mode].label} performance`} label={`${periodText(p)} · ${isClosed(p, perf.today) ? 'closed' : `${RULES[mode].unit} to date`}${s === null ? '' : ` · Score ${s.toFixed(1)} / 100`}`} r={r} nm={perf.nm} />
  }
  return (
    <div className="grid gap-2">
      <p className="text-13 text-ink2">{perf.nm(m.stage)}</p>
      <BestCard best={best} />
      <Fold title="Daily, monthly and yearly results">
        <div className="grid gap-2">
          <RecordCard title="Daily performance" label={`${dayText(view.day)}${view.day === perf.today ? ' · in progress' : ''}`} r={perf.record(m, 'daily', view.day)} nm={perf.nm} />
          {summary('monthly', view.month)}
          {summary('yearly', view.year)}
        </div>
      </Fold>
      <Fold title="Company awards">
        <h3 className="text-sm font-semibold">Recognition badges</h3>
        {badges.length ? <div className="my-1 flex flex-wrap gap-1.5">{badges.map((a) => <AwardTag key={a.period} award={a} period />)}</div> : <p className="text-xs text-ink2">No badges earned in the selected or recent reporting periods.</p>}
        <p className="text-xs text-ink2">Company-wide recognition for closed months and years.</p>
      </Fold>
      <h3 className="mt-2 text-sm font-semibold">Performance notifications</h3>
      <p className="text-xs text-ink2">Daily reports appear after the workday. Monthly and yearly reports appear after their reporting periods close.</p>
      <ul className="grid gap-1.5">
        {reports.map((x) => {
          const r = perf.record(m, x.mode, x.period)
          const s = x.mode === 'daily' ? null : scoreOf(r, x.mode)
          const ms = measuresOf(r)
          return (
            <li key={x.key} className="flex items-start justify-between gap-2 rounded-ctl border border-(--wm-line2) p-2.5">
              <div className="min-w-0">
                <b className="text-13">{`${x.mode === 'daily' ? 'Daily' : RULES[x.mode].label} performance · ${x.mode === 'daily' ? dayText(x.period) : periodText(x.period)}`}</b>
                <p className="text-xs text-ink2">{`${r.completed} of ${r.assigned} assigned completed · ${r.onTime} on time${s === null ? '' : ` · Score ${s.toFixed(1)} / 100`}`}</p>
                <p className="text-xs text-ink2">{keysOf(r).map((k) => `${labelOf(r.stage, k, perf.nm)} ${measureText(k, ms[k])}`).join(' · ')}</p>
                <AwardTag award={x.mode === 'daily' ? undefined : awardFor(perf, m.id, x.mode, x.period)} />
              </div>
              {read.includes(x.key) ? <span className="text-xs text-ink2">Read</span> : <Btn variant="outline" size="sm" onClick={() => markRead(x.key)}>Mark as read</Btn>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
