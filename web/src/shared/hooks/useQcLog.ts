import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { loadQcLog, type LoggedQc, type QcEntry } from '@/data/quality'
import { useOrderState } from '@/domain/orders/orders'
import { sessionQcEntries } from '@/domain/orders/ratings'
import { seedEntry } from '@/domain/quality/quality.map'

const scored = (rows: LoggedQc[]): QcEntry[] => rows.map(seedEntry)

export function useQcLog(): UseQueryResult<QcEntry[]> {
  const log = useQuery({
    queryKey: ['qc-log'],
    queryFn: loadQcLog,
    select: scored,
    staleTime: Infinity,
    gcTime: Infinity,
  })
  useOrderState()
  const made = sessionQcEntries()
  if (!log.data || !made.length) return log
  return { ...log, data: [...log.data, ...scored(made)] }
}
