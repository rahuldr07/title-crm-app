import { useMemo } from 'react'
import type { Person } from '@/data/types'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { monthDays, monthLabel, monthStats, outputFromStageWork } from '@/domain/stats/personStats'
import { dayDate } from '@/shared/lib/ist'
import { iso, parseUsDate } from '@/shared/lib/format'
import { seedToday, useSeedDayFacts } from '@/shared/hooks/useDayFacts'
import { useStageWork } from '@/shared/hooks/useStageWork'
import { OutputCard, StatsView } from '@/shared/ui/stats/StatsView'

function SeedOutput({ person, month }: { person: Person; month: string }) {
  const days = monthDays(month)
  const work = useStageWork({ from: dayDate(days[0] ?? `${month}-01`), to: dayDate(days.at(-1) ?? `${month}-01`) })
  return <OutputCard output={outputFromStageWork(work.people[person.n] ?? null)} />
}

export function SeedStats({ person, month }: { person: Person; month: string }) {
  const clock = useTimeclock()
  const months = useMemo(() => [month], [month])
  const { facts, grace } = useSeedDayFacts(person, months)
  const todayKey = seedToday()
  const stats = useMemo(() => {
    const mine = clock.overtime.filter((o) => o.who === person.id && iso(parseUsDate(o.d)).startsWith(month))
    const sum = (st: string) => mine.filter((o) => o.st === st).reduce((a, o) => a + o.mins, 0)
    return monthStats(facts, todayKey, { approved: sum('approved'), pending: sum('pending') }, grace)
  }, [facts, person.id, month, todayKey, clock.overtime, grace])
  return <StatsView stats={stats} zone="IST" label={monthLabel(month)} output={<SeedOutput person={person} month={month} />} />
}
