import { useMemo } from 'react'
import { lastClosedMonth, membersOf, winnerOf, type Winner } from '@/domain/performance/best'
import { bookOf } from '@/domain/performance/perfModel'
import { useStaff } from '@/domain/people/roster'
import { now } from '@/shared/lib/clock'
import { iso } from '@/shared/lib/format'
import { useDeliveries } from './useDeliveries'
import { useQcLog } from './useQcLog'

export function useBestPerformer(): { loading: boolean; winner: Winner | null } {
  const dels = useDeliveries()
  const qc = useQcLog()
  const staff = useStaff()
  const today = iso(now())
  const winner = useMemo(() => {
    if (!dels.data || !qc.data) return null
    const members = membersOf(staff)
    const book = bookOf(dels.data, qc.data, new Map(members.map((m) => [m.id, m.stage])))
    const month = lastClosedMonth(book, today)
    return month ? winnerOf(book, members, month, today) : null
  }, [dels.data, qc.data, staff, today])
  return { loading: !dels.data || !qc.data, winner }
}
