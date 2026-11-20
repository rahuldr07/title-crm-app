import { useState, type ReactNode } from 'react'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { combine, STAGE_TITLE } from '@/domain/quality/quality.map'
import { useQualityCaps, useQualityStats } from '@/domain/quality/useQualityServer'
import { monthsBetween, periodWindow, type Period } from '@/domain/stats/profile'
import { istDay, istStamp } from '@/shared/lib/ist'
import { useServerDayFacts } from '@/shared/hooks/useDayFacts'
import { InsightsView } from './InsightsView'
import { qualityGroups, qualityTile, timeTiles, type Tile } from './profileHub'

const RECENT = 5

export function ServerInsights({
  staffId,
  accountId,
  title,
  self,
  work,
  time,
  side,
  aside,
}: {
  staffId: string | null
  accountId: string | null
  title: string
  self: boolean
  work: boolean
  time: boolean
  side?: ReactNode
  aside?: ReactNode
}) {
  const [period, setPeriod] = useState<Period>('month')
  const today = istToday()
  const w = periodWindow(period, today)
  const half = periodWindow('half', today)
  const days = useServerDayFacts(staffId, w.first, w.last, today, time)
  const caps = useQualityCaps()
  const scope = self && !caps.view ? 'own' : 'team'
  const scores = work && !!accountId && (scope === 'own' ? caps.own : caps.view)
  const stats = useQualityStats({ since: w.first, until: w.last }, scope)
  const trend = useQualityStats(
    {
      since: half.first,
      until: today,
      ...(accountId ? { person_id: accountId } : {}),
    },
    scope,
  )
  const people = stats.data?.people ?? []
  const figure = combine(people.filter((p) => p.id === accountId))
  const entries = (trend.data?.entries ?? []).filter((e) => e.ratedId === accountId).sort((a, b) => +b.at - +a.at)
  const showTime = time && !!staffId && !days.failed && !days.refused

  const tiles: Tile[] = [
    ...(scores ? [qualityTile(figure.score, figure.count, scope === 'team' && people.length ? combine(people).score : null)] : []),
    ...(showTime ? timeTiles(days.facts ?? [], today, days.grace) : []),
  ]

  return (
    <InsightsView
      title={title}
      period={period}
      onPeriod={setPeriod}
      side={side}
      aside={aside}
      data={{
        tiles,
        output: null,
        quality: scores
          ? qualityGroups(
              entries.map((e) => ({ day: istDay(e.at), score: e.score })),
              monthsBetween(half.first, half.last),
            )
          : null,
        recent: scores
          ? entries.slice(0, RECENT).map((e) => ({
              id: e.id,
              order: e.order,
              stage: STAGE_TITLE[e.stage] ?? e.stage,
              when: `Rated ${istStamp(e.at.toISOString())}`,
              score: e.score,
              defect: e.defect,
            }))
          : null,
        refused: time && staffId ? days.refused : null,
        pending: days.pending || (scores && (stats.isPending || trend.isPending)),
        failed: time && staffId && days.failed ? 'Attendance could not be read from the server' : scores && (stats.isError || trend.isError) ? 'The ratings could not be read from the server' : null,
      }}
    />
  )
}
