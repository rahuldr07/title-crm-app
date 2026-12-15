import { useMemo } from 'react'
import { ASSIGN_STAGES } from '@/data/org'
import { refusal, type Actor } from '@/domain/auth/permissions'
import { useStageName } from '@/domain/company/naming'
import { useStaff } from '@/domain/people/roster'
import { now } from '@/shared/lib/clock'
import { iso } from '@/shared/lib/format'
import { persistedStore } from '@/shared/lib/persisted'
import { useStore } from '@/shared/lib/store'
import { useDeliveries } from '@/shared/hooks/useDeliveries'
import { useQcLog } from '@/shared/hooks/useQcLog'
import { bookOf, recordOf, type Book, type Mode, type Namer, type PerfRecord } from './perfModel'

export interface Member {
  id: string
  n: string
  stage: string
}

export interface Perf {
  loading: boolean
  book: Book
  members: Member[]
  days: string[]
  months: string[]
  years: string[]
  today: string
  nm: Namer
  record: (m: Member, mode: Mode, period: string) => PerfRecord
}

export function usePerf(): Perf {
  const dels = useDeliveries()
  const qc = useQcLog()
  const staff = useStaff()
  const nm = useStageName()
  const today = iso(now())
  const members = useMemo(
    () =>
      staff.flatMap((p) => {
        const stage = p.active === false ? undefined : ASSIGN_STAGES.find((s) => p.dep.includes(s))
        return stage ? [{ id: p.id, n: p.n, stage }] : []
      }),
    [staff],
  )
  const book = useMemo(
    () => bookOf(dels.data ?? [], qc.data ?? [], new Map(members.map((m) => [m.id, m.stage]))),
    [dels.data, qc.data, members],
  )
  const days = useMemo(() => [...new Set([...book.values()].flatMap((m) => [...m.keys()]))].filter((d) => d <= today).sort(), [book, today])
  const months = useMemo(() => [...new Set(days.map((d) => d.slice(0, 7)))].reverse(), [days])
  const years = useMemo(() => [...new Set(days.map((d) => d.slice(0, 4)))].reverse(), [days])
  return {
    loading: !dels.data || !qc.data,
    book,
    members,
    days,
    months,
    years,
    today,
    nm,
    record: (m, _mode, period) => recordOf(book, m.id, m.stage, period, today),
  }
}

const read = persistedStore<string[]>('performance-read', [])

export const useRead = (): string[] => useStore(read)

export const markRead = (key: string): void => {
  const was = read.get()
  if (!was.includes(key)) read.set([...was, key])
}

export interface Hike {
  decision: 'increase' | 'no-increase' | 'defer'
  increase: number | null
  notes: string
  by: string
  on: string
}

const hikes = persistedStore<Record<string, Hike>>('hike-reviews', {})

export const useHikes = (): Record<string, Hike> => useStore(hikes)

export function saveHike(actor: Actor, key: string, h: Hike): string | null {
  const no = refusal(actor, 'people', 'Recording a hike review')
  if (no) return no
  hikes.set({ ...hikes.get(), [key]: h })
  return null
}
