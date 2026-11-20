import { useState, type ReactNode } from 'react'
import type { Person } from '@/data/types'
import { useStageName } from '@/domain/company/naming'
import { qcAverage } from '@/domain/quality/quality'
import { useQcRules } from '@/domain/quality/qcRules'
import { heldStages } from '@/domain/orders/dayLoad'
import { useOrders } from '@/domain/orders/orders'
import { monthsBetween, periodWindow, within, type Period } from '@/domain/stats/profile'
import { fmtDate, iso } from '@/shared/lib/format'
import { dayDate } from '@/shared/lib/ist'
import { now as clockNow } from '@/shared/lib/clock'
import { seedToday, useSeedDayFacts } from '@/shared/hooks/useDayFacts'
import { useDeliveries } from '@/shared/hooks/useDeliveries'
import { useQcLog } from '@/shared/hooks/useQcLog'
import { useStageWork } from '@/shared/hooks/useStageWork'
import { InsightsView } from './InsightsView'
import { doneFrom, finishedTile, onTimeTile, outputGroups, qualityGroups, qualityTile, seedRecent, timeTiles, type Done, type Tile } from './profileHub'

const RECENT = 5

export function SeedInsights({ person, title, self, work, time, side, aside }: { person: Person; title: string; self: boolean; work: boolean; time: boolean; side?: ReactNode; aside?: ReactNode }) {
  const [period, setPeriod] = useState<Period>('month')
  const today = seedToday()
  const w = periodWindow(period, today)
  const half = periodWindow('half', today)
  const stageName = useStageName()
  const qcLog = useQcLog()
  const history = useDeliveries()
  const shown = useQcRules().find((r) => r.k === 'see')?.on ?? false
  const scores = work && (shown || !self)
  const now = useStageWork({ from: dayDate(w.first), to: dayDate(w.last) }).people[person.n] ?? null
  const before = useStageWork({ from: dayDate(w.before.first), to: dayDate(w.before.last) }).people[person.n] ?? null
  const recentWork = useStageWork({ from: dayDate(half.first), to: dayDate(half.last) }).people[person.n] ?? null
  const { facts: all, grace } = useSeedDayFacts(person, monthsBetween(w.first, w.last))
  const facts = all.filter((f) => within(f.day, w))
  const log = qcLog.data ?? []
  const inWindow = log.filter((x) => within(iso(x.d), w))
  const mine = inWindow.filter((x) => x.onName === person.n)
  const orders = useOrders()
  const runDay = iso(clockNow())
  const todayDone = heldStages(person, orders, false, runDay)
    .filter((h) => h.fin)
    .map((h) => ({ order: h.o.id, stage: h.stage, at: dayDate(runDay) }))
  const earlier = (list: readonly Done[]) => list.filter((x) => iso(x.at) < runDay)
  const done = [...earlier(doneFrom(now?.items ?? [])), ...(within(runDay, w) ? todayDone : [])]
  const finished = done.map((x) => iso(x.at))

  const tiles: Tile[] = [
    ...(work ? [finishedTile(finished.length, earlier(doneFrom(before?.items ?? [])).length, period === 'half' ? w.beforeLabel : `${w.beforeLabel} by the same day`, within(runDay, w) ? todayDone.length : 0)] : []),
    ...(scores ? [qualityTile(qcAverage(mine), mine.length, qcAverage(inWindow), { avg: qcAverage(log.filter((x) => x.onName === person.n && (period === 'month' ? iso(x.d).startsWith(w.before.first.slice(0, 7)) : within(iso(x.d), w.before)))), label: w.beforeLabel })] : []),
    ...(work && now ? [onTimeTile(now.onBudget, now.expected)] : []),
    ...(time ? timeTiles(facts, today, grace) : []),
  ]
  const ownRows = log.filter((x) => x.onName === person.n).map((x) => ({ day: iso(x.d), score: x.score }))

  return (
    <InsightsView
      title={title}
      period={period}
      onPeriod={setPeriod}
      side={side}
      aside={aside}
      data={{
        tiles,
        output: work && time ? outputGroups(w, finished, facts, today, person.cap, grace) : null,
        quality: scores ? qualityGroups(ownRows, monthsBetween(half.first, half.last)) : null,
        recent: work
          ? seedRecent([...earlier(doneFrom(recentWork?.items ?? [])), ...todayDone], scores ? log : [], person.n, stageName, (d) => (iso(d) === runDay ? 'Today' : fmtDate(d)), RECENT)
          : null,
        pending: qcLog.isPending || history.isPending,
        failed: null,
      }}
    />
  )
}
