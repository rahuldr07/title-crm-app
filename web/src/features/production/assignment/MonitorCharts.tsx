import type { ReactNode } from 'react'
import { SOON_HOURS } from '@/shared/lib/due'
import { cn } from '@/shared/lib/cn'
import { Press } from '@/shared/ui/Button'
import type { Task, Totals } from './monitor'
import { Icon, Panel, PICKED, Track } from './MonitorLook'
import { BUCKETS, bucketOf, CAUSES, hoursText, share, type Watch } from './monitorViews'

export interface ChartRow {
  key: string
  name: string
  t: Totals
}

const SERIES = [
  { key: 'done', label: 'Completed', bar: 'bg-(--wm-done) text-primary-foreground', said: true },
  { key: 'safe', label: 'Pending · on track', bar: 'bg-(--wm-safe) text-foreground', said: true },
  { key: 'risk', label: 'At risk', bar: 'bg-(--wm-risk)', said: false },
  { key: 'late', label: 'Overdue', bar: 'bg-(--wm-late)', said: false },
] as const

const Dot = ({ className }: { className: string }) => <span className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', className)} aria-hidden />

const ROW = 'rounded-ctl border border-transparent text-left hover:bg-(--wm-soft)'

export function WorkloadChart({ rows, title, onPick, foot }: { rows: readonly ChartRow[]; title: string; onPick?: (key: string) => void; foot: ReactNode }) {
  const step = Math.max(1, Math.ceil(Math.max(4, ...rows.map((r) => r.t.total)) / 4))
  const max = step * 4
  return (
    <Panel title={title} sub="Stage tasks by completion and checkpoint" tag="Today" foot={foot}>
      <div className="mt-4 mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink2">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <Dot className={s.bar} />
            {s.label}
          </span>
        ))}
      </div>
      <div className="grid gap-1.5" role="list" aria-label={title}>
        {rows.map((r) => {
          const said = `${r.name}: ${r.t.done} completed, ${r.t.safe} on track, ${r.t.risk} at risk, ${r.t.late} overdue`
          const body = (
            <>
              <span className="truncate text-13 font-semibold text-ink2">{r.name}</span>
              <span className="flex h-5 overflow-hidden rounded-xs bg-(--wm-soft)">
                {SERIES.map((s) => (r.t[s.key] ? <span key={s.key} className={cn('flex items-center justify-center text-xs font-semibold', s.bar)} style={{ width: `${(100 * r.t[s.key]) / max}%` }}>{s.said && r.t[s.key] / max >= 0.1 ? r.t[s.key] : ''}</span> : null))}
              </span>
              <span className="text-right font-mono text-13 tabular-nums">{r.t.total}</span>
            </>
          )
          const grid = 'grid w-full grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2.5rem] items-center gap-2 px-1.5 py-1'
          return (
            <div key={r.key} role="listitem">
              {onPick ? (
                <Press label={`${said}. Show ${r.name}`} className={cn(grid, ROW)} onClick={() => onPick(r.key)}>
                  {body}
                </Press>
              ) : (
                <div className={grid} aria-label={said}>{body}</div>
              )}
            </div>
          )
        })}
      </div>
    </Panel>
  )
}

const RING = 2 * Math.PI * 44

export function HealthChart({ t, watch, onWatch }: { t: Totals; watch: Watch; onWatch: (w: Watch) => void }) {
  const parts = [
    { key: 'safe' as const, label: 'On track', note: `More than ${SOON_HOURS}h left`, stroke: 'var(--wm-safe)', dot: 'bg-(--wm-safe)', n: t.safe },
    { key: 'risk' as const, label: 'At risk', note: `Due within ${SOON_HOURS}h`, stroke: 'var(--wm-risk)', dot: 'bg-(--wm-risk)', n: t.risk },
    { key: 'late' as const, label: 'Overdue', note: 'Past the checkpoint', stroke: 'var(--wm-late)', dot: 'bg-(--wm-late)', n: t.late },
  ]
  let at = 0
  return (
    <Panel title="Delivery health" sub="Every open stage task in this view" tag={watch === 'all' ? 'Live view' : 'Filtered queue'}>
      <div className="mt-3 grid items-center gap-3 @min-[22rem]:grid-cols-2">
        <div className="relative mx-auto aspect-square w-full max-w-44">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" role="img" aria-label={`${t.pending} pending tasks: ${t.safe} on track, ${t.risk} at risk, ${t.late} overdue`}>
            <circle cx="60" cy="60" r="44" fill="none" stroke="var(--wm-track)" strokeWidth="15" />
            {parts.map((p) => {
              const arc = t.pending ? (p.n / t.pending) * RING : 0
              const node = arc > 0 ? <circle key={p.key} cx="60" cy="60" r="44" fill="none" stroke={p.stroke} strokeWidth="15" strokeDasharray={`${arc} ${RING - arc}`} strokeDashoffset={-at} /> : null
              at += arc
              return node
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <strong className="font-mono text-title tabular-nums">{t.pending}</strong>
            <span className="text-xs text-ink2">Pending tasks</span>
          </div>
        </div>
        <div className="grid gap-1">
          {parts.map((p) => (
            <Press key={p.key} label={`${p.label}: ${p.n}. Show these in the queue`} aria-pressed={watch === p.key} className={cn('flex w-full items-center gap-2 px-2 py-2', ROW, watch === p.key && PICKED)} onClick={() => onWatch(watch === p.key ? 'all' : p.key)}>
              <Dot className={p.dot} />
              <span className="min-w-0 flex-1">
                <span className="block text-13 font-semibold">{p.label}</span>
                <span className="block text-xs text-ink2">{p.note}</span>
              </span>
              <strong className="font-mono text-lg tabular-nums">{p.n}</strong>
            </Press>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 rounded-ctl border border-(--wm-line2) bg-(--wm-soft) px-3 py-2 text-13 text-ink2">
        <Icon name="info" size={15} />
        <span>
          <b className="text-foreground">{share(t.late + t.risk, t.pending)}% of pending work</b> needs attention{t.pending ? '. Pick a status to filter the queue.' : '.'}
        </span>
      </div>
    </Panel>
  )
}

export function DelayDrivers({ tasks }: { tasks: readonly Task[] }) {
  const late = tasks.filter((t) => t.late)
  return (
    <section className="rounded-card border border-border bg-card px-4 py-3">
      <div className="grid items-center gap-4 @min-[40rem]:grid-cols-[1fr_2.4fr]">
        <div>
          <h2 className="tf-heading">Why stages are late</h2>
          <p className="mt-1 text-13 text-ink2">{late.length} overdue {late.length === 1 ? 'task' : 'tasks'} by cause</p>
        </div>
        <div className="grid gap-3 @min-[30rem]:grid-cols-3">
          {CAUSES.map((c) => {
            const n = late.filter((t) => t.cause === c.key).length
            return (
              <div key={c.key}>
                <span className="block text-13 text-ink2">{c.label}</span>
                <strong className="font-mono text-xl tabular-nums">{n}</strong>
                <Track pct={share(n, late.length)} tone="bad" />
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export function DeadlineChart({ tasks, at, watch, onWatch }: { tasks: readonly Task[]; at: Date; watch: Watch; onWatch: (w: Watch) => void }) {
  const counts = BUCKETS.map((b) => ({ ...b, n: tasks.filter((t) => bucketOf(t, at) === b.key).length }))
  const max = Math.max(1, ...counts.map((c) => c.n))
  return (
    <Panel title="Deadline pressure" sub="How soon each listed stage is due" tag={`${tasks.length} listed`} foot={<span>Pick a bar to open its stages. Counts come from the stage checkpoints, not a separate timer.</span>}>
      <div className="mt-3 grid gap-1">
        {counts.map((c) => (
          <Press key={c.key} label={`${c.label}: ${c.n}. Show these in the queue`} aria-pressed={watch === c.key} className={cn('grid w-full grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_2.5rem] items-center gap-2 px-1.5 py-1.5', ROW, watch === c.key && PICKED)} onClick={() => onWatch(watch === c.key ? 'all' : c.key)}>
            <span className="flex items-center gap-1.5 text-13 text-ink2">
              <Dot className={c.bar} />
              {c.label}
            </span>
            <span className="h-3 overflow-hidden rounded-full bg-(--wm-soft)">
              <span className={cn('block h-full rounded-full', c.bar)} style={{ width: `${(100 * c.n) / max}%` }} />
            </span>
            <strong className="text-right font-mono tabular-nums">{c.n}</strong>
          </Press>
        ))}
      </div>
    </Panel>
  )
}

export function CapacityChart({ rows, t }: { rows: readonly ChartRow[]; t: Totals }) {
  return (
    <Panel
      title="Workload capacity"
      sub="Assigned stage tasks against the daily target"
      tag="Task count"
      foot={<span>Stage time still to spend: <b className="text-foreground">{hoursText(t.hours)}</b>. Check who is in and how hard the orders are before moving work; a count is not capacity.</span>}
    >
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <strong className="font-mono text-xl tabular-nums">{`${t.total} / ${t.cap}`}</strong>
          <span className="block text-13 text-ink2">Assigned / daily target</span>
        </div>
        <div className="text-right">
          <strong className="font-mono text-lg tabular-nums">{t.room}</strong>
          <span className="block text-13 text-ink2">Unfilled slots</span>
        </div>
      </div>
      <div className="mt-3 grid gap-2">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_4.5rem] items-center gap-2">
            <span className="truncate text-13 text-ink2" title={r.name}>{r.name}</span>
            <Track pct={share(r.t.total, r.t.cap)} tone={r.t.total > r.t.cap ? 'bad' : 'blue'} />
            <span className="text-right font-mono text-13 tabular-nums">{`${r.t.total} / ${r.t.cap}`}</span>
          </div>
        ))}
      </div>
    </Panel>
  )
}
