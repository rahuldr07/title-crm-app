import type { Delivery } from '@/data/deliveries'
import type { QcEntry } from '@/data/quality'
import { monthStats, type DayFact, type MonthStats } from '@/domain/stats/personStats'
import { bucketsOf, monthlyAverages, versus, within, type PeriodWindow } from '@/domain/stats/profile'
import { averageText } from '@/domain/quality/quality'

export interface Tile {
  title: string
  value: string
  detail: string
}

export interface RecentRow {
  id: string
  order: string
  stage: string
  when: string
  score: number | null
  defect: boolean
}

export interface Insights {
  tiles: Tile[]
  output: { x: string; values: number[] }[] | null
  quality: { x: string; values: number[] }[] | null
  recent: RecentRow[] | null
  pending: boolean
  failed: string | null
  refused?: string | null
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export const finishedTile = (now: number, before: number, label: string, today = 0): Tile => ({
  title: 'Stages finished',
  value: String(now),
  detail: today ? `${versus(now - today, before, label)}, not counting today’s ${today}` : versus(now, before, label),
})

export const qualityTile = (avg: number | null, n: number, team: number | null): Tile => ({
  title: 'Quality score',
  value: avg === null ? '—' : `${averageText(avg)} / 5`,
  detail: !n ? `Nothing checked yet${team === null ? '' : ` · team ${averageText(team)}`}` : team === null ? `from ${plural(n, 'check')}` : `Team average ${averageText(team)}`,
})

export const onTimeTile = (pct: number, team: number): Tile => ({
  title: 'On time',
  value: `${pct}%`,
  detail: `Team average ${team}% on the same stages`,
})

const tileValue = (stats: MonthStats, title: string): number => stats.tiles.find((t) => t.title === title)?.value ?? 0

const hours = (mins: number) => `${Math.round(mins / 60)}h`

export function timeTiles(facts: readonly DayFact[], today: string, grace: number): Tile[] {
  const stats = monthStats(facts, today, { approved: 0, pending: 0 }, grace)
  return [
    {
      title: 'Hours worked',
      value: hours(stats.hours.workedMins),
      detail: `of ${hours(stats.hours.expectedToDate)} expected`,
    },
    {
      title: 'Days present',
      value: String(tileValue(stats, 'Days present')),
      detail: `${tileValue(stats, 'Days at home')} from home · ${tileValue(stats, 'Late marks')} late`,
    },
  ]
}

export function outputGroups(w: PeriodWindow, finishedDays: readonly string[], facts: readonly DayFact[], today: string, cap: number, grace: number): { x: string; values: number[] }[] {
  return bucketsOf(w).map((b) => {
    const present = tileValue(
      monthStats(
        facts.filter((f) => within(f.day, b)),
        today,
        { approved: 0, pending: 0 },
        grace,
      ),
      'Days present',
    )
    return {
      x: b.label,
      values: [finishedDays.filter((d) => within(d, b)).length, cap * present],
    }
  })
}

export function qualityGroups(rows: readonly { day: string; score: number }[], months: readonly string[]): { x: string; values: number[] }[] {
  return monthlyAverages(rows, months).flatMap((m) => (m.avg === null ? [] : [{ x: m.label, values: [Math.round(m.avg * 10) / 10] }]))
}

export interface Done {
  order: string
  stage: string
  at: Date
}

export const doneFrom = (items: readonly { d: Delivery; st: string }[]): Done[] => items.map((x) => ({ order: x.d.id, stage: x.st, at: x.d.d }))

export function seedRecent(done: readonly Done[], log: readonly QcEntry[], name: string, stage: (k: string) => string, when: (d: Date) => string, most: number): RecentRow[] {
  return [...done]
    .sort((a, b) => +b.at - +a.at)
    .slice(0, most)
    .map((x) => {
      const rated = log.find((r) => r.order === x.order && r.stage === x.stage && r.onName === name)
      return { id: `${x.order}:${x.stage}`, order: x.order, stage: stage(x.stage), when: when(x.at), score: rated?.score ?? null, defect: rated?.defect ?? false }
    })
}

export interface ComingRow {
  label: string
  value: string
  to: string
}

export function comingRows({
  left,
  holiday,
  waiting,
  payslip,
}: {
  left: readonly [string, string][] | null
  holiday: string | null
  waiting: number | null
  payslip: string | null | undefined
}): ComingRow[] {
  return [
    ...(left
      ? [
          {
            label: 'Leave left',
            value: left.length
              ? left
                  .slice(0, 2)
                  .map(([t, l]) => `${l} ${t.toLowerCase()}`)
                  .join(' · ')
              : 'No yearly quota',
            to: '/me/time',
          },
        ]
      : []),
    {
      label: 'Next holiday',
      value: holiday ?? 'None on the calendar',
      to: '/me/time',
    },
    ...(waiting === null
      ? []
      : [
          {
            label: 'Requests',
            value: waiting ? `${plural(waiting, 'request')} waiting` : 'Nothing waiting',
            to: '/me/time',
          },
        ]),
    ...(payslip === undefined
      ? []
      : [
          {
            label: 'Latest payslip',
            value: payslip ? `${payslip} · ready` : 'None published yet',
            to: '/me/pay',
          },
        ]),
  ]
}

export function workLine(orders: number, next: { rel: string; late?: string } | null): string {
  if (!orders) return 'Nothing in progress'
  const head = `${plural(orders, 'order')} in progress`
  return next ? `${head} · ${next.late ? `next is ${next.rel}` : `next due ${next.rel}`}` : head
}

export function heroChips({
  role,
  departments,
  shift,
  joined,
  since,
  manager,
}: {
  role: string
  departments: string
  shift: string | null
  joined: string | null
  since: string | null
  manager: string | null
}): string[] {
  return [departments ? `${role} · ${departments}` : role, ...(shift ? [shift] : []), ...(joined && since ? [`${joined} · since ${since}`] : []), ...(manager ? [`Reports to ${manager}`] : [])]
}
