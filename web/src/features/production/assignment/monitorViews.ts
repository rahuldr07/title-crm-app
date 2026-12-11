import { SOON_HOURS } from '@/shared/lib/due'
import { spanText } from '@/shared/lib/format'
import type { Cause, Member, Task, Totals } from './monitor'

export type Bucket = 'late' | 'h1' | 'soon' | 'h12' | 'later'

export type Watch = 'all' | 'risk' | 'late' | 'safe' | 'blocked' | Exclude<Bucket, 'late'>

const H = 3600_000

export const BUCKETS: { key: Bucket; label: string; bar: string }[] = [
  { key: 'late', label: 'Overdue', bar: 'bg-danger-solid' },
  { key: 'h1', label: 'Due within 1h', bar: 'bg-warning-solid' },
  { key: 'soon', label: `Due in 1–${SOON_HOURS}h`, bar: 'bg-hue-amber-solid' },
  { key: 'h12', label: `Due in ${SOON_HOURS}–12h`, bar: 'bg-info-solid' },
  { key: 'later', label: 'More than 12h', bar: 'bg-success-solid' },
]

export function bucketOf(t: Pick<Task, 'at' | 'late'>, ref: Date): Bucket {
  if (t.late) return 'late'
  const left = t.at ? t.at.getTime() - ref.getTime() : Infinity
  return left <= H ? 'h1' : left <= SOON_HOURS * H ? 'soon' : left <= 12 * H ? 'h12' : 'later'
}

export const WATCH_TITLE: Record<Watch, string> = {
  all: 'Priority orders',
  late: 'Overdue stages',
  risk: 'At-risk stages',
  safe: 'On-track stages',
  blocked: 'Stages held up by something else',
  h1: 'Due within 1 hour',
  soon: `Due in 1–${SOON_HOURS} hours`,
  h12: `Due in ${SOON_HOURS}–12 hours`,
  later: 'Due in more than 12 hours',
}

export function inWatch(t: Task, watch: Watch, ref: Date): boolean {
  if (watch === 'all') return true
  if (watch === 'late') return t.late
  if (watch === 'risk') return t.risk
  if (watch === 'safe') return !t.late && !t.risk
  if (watch === 'blocked') return t.cause !== 'queue'
  return bucketOf(t, ref) === watch
}

export const urgent = (tasks: readonly Task[]): Task[] =>
  tasks.filter((t) => t.late || t.risk).sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity) || a.order.localeCompare(b.order))

export const ordered = (tasks: readonly Task[]): Task[] =>
  [...tasks].sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity) || a.order.localeCompare(b.order))

export const clockText = (t: Pick<Task, 'at' | 'late'>, ref: Date): string =>
  !t.at ? 'No checkpoint' : t.late ? `Late · ${spanText(ref.getTime() - t.at.getTime())}` : `Due in ${spanText(t.at.getTime() - ref.getTime())}`

export const hoursText = (h: number): string => (h > 0 ? spanText(h * H) : '—')

export const CAUSES: { key: Cause; label: string }[] = [
  { key: 'queue', label: 'Current stage or queue' },
  { key: 'waiting', label: 'Waiting status or documents' },
  { key: 'upstream', label: 'Earlier stage not finished' },
]

export const share = (n: number, of: number): number => (of > 0 ? Math.round((100 * n) / of) : 0)

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function memberNote(m: Member, tasks: readonly Task[]): string {
  const due = urgent(tasks.filter((t) => t.ownerId === m.id))
  const head = `You have ${plural(m.done + m.pending, 'task')} today: ${m.done} completed and ${m.pending} pending.`
  return due.length
    ? `${head} ${plural(due.length, 'task needs', 'tasks need')} priority: ${due.map((t) => t.order).join(', ')}. Work on late stages and the nearest checkpoints first, and flag any blocker.`
    : `${head} Every checkpoint is on track.`
}

export const leadNote = (dept: string, t: Totals): string =>
  `${dept} has ${t.late} overdue and ${t.risk} at-risk stage tasks. Review the earliest checkpoints, tell the people holding them, and move work to whoever has room. ${plural(t.blocked, 'task is', 'tasks are')} waiting on something outside the stage.`

export const RISK_WORDS = `Due within ${SOON_HOURS}h`
