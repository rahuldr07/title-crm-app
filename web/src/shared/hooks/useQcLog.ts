import { useCallback } from 'react'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { loadQcLog, type LoggedQc, type QcEntry } from '@/data/quality'
import { useWorkflow } from '@/domain/company/workflow'
import { useOrderState } from '@/domain/orders/orders'
import { sessionQcEntries } from '@/domain/orders/ratings'
import { seedEntry } from '@/domain/quality/quality.map'

export function useQcLog(): UseQueryResult<QcEntry[]> {
  const { scale } = useWorkflow()
  const select = useCallback((rows: LoggedQc[]) => rows.map((r) => seedEntry(r, scale)), [scale])
  const log = useQuery({
    queryKey: ['qc-log'],
    queryFn: loadQcLog,
    select,
    staleTime: Infinity,
    gcTime: Infinity,
  })
  useOrderState()
  const made = sessionQcEntries()
  if (!log.data || !made.length) return log
  return { ...log, data: [...log.data, ...made.map((r) => seedEntry(r, scale))] }
}
