import type { ReactNode } from 'react'
import { SOON_HOURS } from '@/shared/lib/due'
import { Press } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { cn } from '@/shared/lib/cn'
import type { Task, Totals } from './monitor'
import { BUCKETS, bucketOf, CAUSES, hoursText, share, type Watch } from './monitorViews'

export interface ChartRow {
  key: string
  name: string
  t: Totals
}

const SERIES = [
  { key: 'done', label: 'Completed', bar: 'bg-primary text-primary-foreground' },
  { key: 'safe', label: 'Pending · on track', bar: 'bg-info-soft text-foreground' },
  { key: 'risk', label: 'At risk', bar: 'bg-warning-solid text-primary-foreground' },
  { key: 'late', label: 'Overdue', bar: 'bg-danger-solid text-primary-foreground' },
] as const

const Tag = ({ children }: { children: string }) => <span className="rounded-xs border border-border bg-surface2 px-2 py-0.5 text-xs font-semibold whitespace-nowrap">{children}</span>

const Dot = ({ className }: { className: string }) => <span className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', className)} aria-hidden />

export const Track = ({ pct, className = 'bg-primary' }: { pct: number; className?: string }) => (
  <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-surface3" aria-hidden>
    <span className={cn('block h-full rounded-full', className)} style={{ width: `${Math.min(100, pct)}%` }} />
  </span>
)

const Foot = ({ children }: { children: ReactNode }) => <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-13">{children}</div>

export function WorkloadChart({ rows, title, onPick, picked, foot }: { rows: readonly ChartRow[]; title: string; onPick?: (key: string) => void; picked?: string; foot: ReactNode }) {
  const step = Math.max(1, Math.ceil(Math.max(4, ...rows.map((r) => r.t.total)) / 4))
  const max = step * 4
  return (
    <Card outline padded>
      <CardHead title={title} actions={<Tag>Today</Tag>} />
      <Note>Stage tasks by completion and checkpoint</Note>
      <div className="my-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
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
              <span className="truncate text-13 font-semibold">{r.name}</span>
              <span className="flex h-5 overflow-hidden rounded-xs bg-surface2">
                {SERIES.map((s) => (r.t[s.key] ? <span key={s.key} className={cn('flex items-center justify-center text-xs font-semibold', s.bar)} style={{ width: `${(100 * r.t[s.key]) / max}%` }}>{r.t[s.key] / max >= 0.1 ? r.t[s.key] : ''}</span> : null))}
              </span>
              <span className="text-right font-mono text-13 tabular-nums">{r.t.total}</span>
            </>
          )
          const grid = 'grid w-full grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2.5rem] items-center gap-2 rounded-ctl px-1.5 py-1 text-left'
          return (
            <div key={r.key} role="listitem">
              {onPick ? (
                <Press label={`${said}. Show ${r.name}`} className={cn(grid, 'hover:bg-surface2', picked === r.key && 'bg-accent-soft')} onClick={() => onPick(r.key)}>
                  {body}
                </Press>
              ) : (
                <div className={grid} aria-label={said}>{body}</div>
              )}
            </div>
          )
        })}
      </div>
      <Foot>{foot}</Foot>
    </Card>
  )
}

const RING = 2 * Math.PI * 44

export function HealthChart({ t, watch, onWatch }: { t: Totals; watch: Watch; onWatch: (w: Watch) => void }) {
  const parts = [
    { key: 'safe' as const, label: 'On track', note: `More than ${SOON_HOURS}h left`, stroke: 'var(--info-solid)', dot: 'bg-info-solid', n: t.safe },
    { key: 'risk' as const, label: 'At risk', note: `Due within ${SOON_HOURS}h`, stroke: 'var(--warning-solid)', dot: 'bg-warning-solid', n: t.risk },
    { key: 'late' as const, label: 'Overdue', note: 'Past the checkpoint', stroke: 'var(--danger-solid)', dot: 'bg-danger-solid', n: t.late },
  ]
  let at = 0
  return (
    <Card outline padded>
      <CardHead title="Delivery health" actions={<Tag>{watch === 'all' ? 'Live view' : 'Filtered queue'}</Tag>} />
      <Note>Every open stage task in this view</Note>
      <div className="mt-3 grid items-center gap-3 @min-[22rem]:grid-cols-2">
        <div className="relative mx-auto aspect-square w-full max-w-44">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" role="img" aria-label={`${t.pending} pending tasks: ${t.safe} on track, ${t.risk} at risk, ${t.late} overdue`}>
            <circle cx="60" cy="60" r="44" fill="none" stroke="var(--surface3)" strokeWidth="15" />
            {parts.map((p) => {
              const arc = t.pending ? (p.n / t.pending) * RING : 0
              const node = arc > 0 ? <circle key={p.key} cx="60" cy="60" r="44" fill="none" stroke={p.stroke} strokeWidth="15" strokeDasharray={`${arc} ${RING - arc}`} strokeDashoffset={-at} /> : null
              at += arc
              return node
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <strong className="font-mono text-title tabular-nums">{t.pending}</strong>
            <span className="text-xs">Pending tasks</span>
          </div>
        </div>
        <div className="grid gap-1">
          {parts.map((p) => (
            <Press key={p.key} label={`${p.label}: ${p.n}. Show these in the queue`} aria-pressed={watch === p.key} className={cn('flex w-full items-center gap-2 rounded-ctl px-2 py-2 text-left hover:bg-surface2', watch === p.key && 'bg-accent-soft')} onClick={() => onWatch(watch === p.key ? 'all' : p.key)}>
              <Dot className={p.dot} />
              <span className="min-w-0 flex-1">
                <span className="block text-13 font-semibold">{p.label}</span>
                <span className="block text-xs">{p.note}</span>
              </span>
              <strong className="font-mono text-lg tabular-nums">{p.n}</strong>
            </Press>
          ))}
        </div>
      </div>
      <div className="mt-3 rounded-ctl bg-surface2 px-3 py-2 text-13">
        <b>{share(t.late + t.risk, t.pending)}% of pending work</b> needs attention{t.pending ? '. Pick a status to filter the queue.' : '.'}
      </div>
    </Card>
  )
}

export function DelayDrivers({ tasks }: { tasks: readonly Task[] }) {
  const late = tasks.filter((t) => t.late)
  return (
    <Card outline padded>
      <div className="grid items-center gap-4 @min-[40rem]:grid-cols-[1fr_2.4fr]">
        <div>
          <h2 className="tf-heading">Why stages are late</h2>
          <Note>{late.length} overdue {late.length === 1 ? 'task' : 'tasks'} by cause</Note>
        </div>
        <div className="grid gap-3 @min-[30rem]:grid-cols-3">
          {CAUSES.map((c) => {
            const n = late.filter((t) => t.cause === c.key).length
            return (
              <div key={c.key}>
                <span className="block text-13">{c.label}</span>
                <strong className="font-mono text-xl tabular-nums">{n}</strong>
                <Track pct={share(n, late.length)} className="bg-danger-solid" />
              </div>
            )
          })}
        </div>
      </div>
    </Card>
  )
}

export function DeadlineChart({ tasks, at, watch, onWatch }: { tasks: readonly Task[]; at: Date; watch: Watch; onWatch: (w: Watch) => void }) {
  const counts = BUCKETS.map((b) => ({ ...b, n: tasks.filter((t) => bucketOf(t, at) === b.key).length }))
  const max = Math.max(1, ...counts.map((c) => c.n))
  return (
    <Card outline padded>
      <CardHead title="Deadline pressure" actions={<Tag>{`${tasks.length} listed`}</Tag>} />
      <Note>How soon each listed stage is due</Note>
      <div className="mt-3 grid gap-1">
        {counts.map((c) => (
          <Press key={c.key} label={`${c.label}: ${c.n}. Show these in the queue`} aria-pressed={watch === c.key} className={cn('grid w-full grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_2.5rem] items-center gap-2 rounded-ctl px-1.5 py-1.5 text-left hover:bg-surface2', watch === c.key && 'bg-accent-soft')} onClick={() => onWatch(watch === c.key ? 'all' : c.key)}>
            <span className="flex items-center gap-1.5 text-13">
              <Dot className={c.bar} />
              {c.label}
            </span>
            <span className="h-3 overflow-hidden rounded-full bg-surface2">
              <span className={cn('block h-full rounded-full', c.bar)} style={{ width: `${(100 * c.n) / max}%` }} />
            </span>
            <strong className="text-right font-mono tabular-nums">{c.n}</strong>
          </Press>
        ))}
      </div>
      <Foot>
        <span>Pick a bar to open its stages. Counts come from the stage checkpoints, not a separate timer.</span>
      </Foot>
    </Card>
  )
}

export function CapacityChart({ rows, t }: { rows: readonly ChartRow[]; t: Totals }) {
  return (
    <Card outline padded>
      <CardHead title="Workload capacity" actions={<Tag>Task count</Tag>} />
      <Note>Assigned stage tasks against the daily target</Note>
      <CardBody>
        <div className="mt-3 flex items-end justify-between gap-3">
          <div>
            <strong className="font-mono text-xl tabular-nums">{`${t.total} / ${t.cap}`}</strong>
            <span className="block text-13">Assigned / daily target</span>
          </div>
          <div className="text-right">
            <strong className="font-mono text-lg tabular-nums">{t.room}</strong>
            <span className="block text-13">Unfilled slots</span>
          </div>
        </div>
        <div className="mt-3 grid gap-2">
          {rows.map((r) => (
            <div key={r.key} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_4.5rem] items-center gap-2">
              <span className="truncate text-13" title={r.name}>{r.name}</span>
              <Track pct={share(r.t.total, r.t.cap)} className={r.t.total > r.t.cap ? 'bg-danger-solid' : 'bg-primary'} />
              <span className="text-right font-mono text-13 tabular-nums">{`${r.t.total} / ${r.t.cap}`}</span>
            </div>
          ))}
        </div>
      </CardBody>
      <Foot>
        <span>Stage time still to spend: <b>{hoursText(t.hours)}</b>. Check who is in and how hard the orders are before moving work; a count is not capacity.</span>
      </Foot>
    </Card>
  )
}

