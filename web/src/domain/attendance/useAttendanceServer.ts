import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError, refusalOf } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { wallNow } from '@/shared/lib/clock'
import { addDays, istDay } from '@/shared/lib/ist'
import {
  addCorrection,
  addLateReason,
  addOvertime,
  addShift,
  addSite,
  addSwap,
  changeSettings,
  changeShift,
  changeSite,
  decideCorrection,
  decideOvertime,
  decideSwap,
  fetchCorrections,
  fetchDays,
  fetchLate,
  fetchOvertime,
  fetchRoster,
  fetchSettings,
  fetchShifts,
  fetchSites,
  fetchSwaps,
  fetchToday,
  removeSite,
  respondSwap,
  retireShift,
  sendPunch,
  setLocation,
  setEntry,
  setPattern,
  waiveLate,
  type CorrectionBody,
  type LocationCode,
  type PunchBody,
  type ShiftBody,
  type SiteBody,
  type WireSettings,
} from './attendance.api'
import { leaveServerAttendance, setServerAttendance, type AttendanceCaps, type AttendanceSlice } from './attendanceBook'

const ATTENDANCE_KEY = ['attendance']

const queue = createWriteQueue()

export const useAttendanceWritesPending = queue.usePending

const capsOf = (held: readonly string[]): AttendanceCaps => ({
  punch: held.includes('attendance.punch'),
  view: held.includes('attendance.view'),
  manage: held.includes('attendance.manage'),
  corrections: held.includes('attendance.approve_corrections'),
  overtime: held.includes('attendance.approve_overtime'),
  swaps: held.includes('attendance.approve_swaps'),
})

type Read<T> = { ok: true; value: T } | { ok: false; noRecord: boolean }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    (e: unknown) => ({ ok: false as const, noRecord: e instanceof AppError && e.code === 'attendance.no_staff_record' }),
  )

export function useAttendanceServer(): void {
  const { account, authState } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const on = account !== null && authState === 'authenticated' && caps.punch

  const q = useQuery({
    queryKey: [...ATTENDANCE_KEY, 'book', account?.account_id, account?.tenant_id, on],
    queryFn: async () => {
      const [today, sites, shifts, settings, corrections, overtime, swaps] = await Promise.all([
        read(fetchToday()),
        read(fetchSites()),
        read(fetchShifts()),
        read(fetchSettings()),
        read(fetchCorrections()),
        read(fetchOvertime()),
        read(fetchSwaps()),
      ])
      const unread: AttendanceSlice[] = []
      const noRecord = [today, corrections, overtime, swaps].some((r) => !r.ok && r.noRecord)
      const check = (name: AttendanceSlice, r: Read<unknown>, own: boolean) => {
        if (!r.ok && !(own && r.noRecord)) unread.push(name)
      }
      check('today', today, true)
      check('sites', sites, false)
      check('shifts', shifts, false)
      check('settings', settings, false)
      check('corrections', corrections, true)
      check('overtime', overtime, true)
      check('swaps', swaps, true)
      return {
        today: today.ok ? today.value : null,
        noRecord,
        sites: sites.ok ? sites.value : [],
        shifts: shifts.ok ? shifts.value : [],
        settings: settings.ok ? settings.value : null,
        corrections: corrections.ok ? corrections.value : [],
        overtime: overtime.ok ? overtime.value : [],
        swaps: swaps.ok ? swaps.value : [],
        unread,
      }
    },
    enabled: on,
    retry: false,
    staleTime: 20_000,
  })

  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerAttendance({ ...data, caps })
    else if (on && error)
      setServerAttendance({ today: null, noRecord: false, sites: [], shifts: [], settings: null, corrections: [], overtime: [], swaps: [], caps, unread: ['today', 'sites', 'shifts', 'settings', 'corrections', 'overtime', 'swaps'] })
    else if (!on || isPending) leaveServerAttendance()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, caps.punch, caps.view, caps.manage, caps.corrections, caps.overtime, caps.swaps])
}

const useScope = () => {
  const { account, authState } = useSession()
  return { account, on: account !== null && authState === 'authenticated', scope: [account?.account_id, account?.tenant_id] as const }
}

export const istToday = (): string => istDay(wallNow())

export function useRoster(first: string, last: string, enabled: boolean) {
  const { on, scope } = useScope()
  return useQuery({ queryKey: [...ATTENDANCE_KEY, 'roster', ...scope, first, last], queryFn: () => fetchRoster(first, last), enabled: on && enabled, retry: false, staleTime: 15_000 })
}

export function useDays(first: string, last: string, enabled: boolean, who?: string) {
  const { on, scope } = useScope()
  return useQuery({ queryKey: [...ATTENDANCE_KEY, 'days', ...scope, first, last, who ?? ''], queryFn: () => fetchDays(first, last, who), enabled: on && enabled, retry: false, staleTime: 15_000 })
}

export function useDaysIn(spans: readonly (readonly [string, string])[], enabled: boolean, who?: string) {
  const { on, scope } = useScope()
  return useQuery({
    queryKey: [...ATTENDANCE_KEY, 'days-in', ...scope, spans.map((x) => x.join('/')).join(','), who ?? ''],
    queryFn: async () => (await Promise.all(spans.map(([first, last]) => fetchDays(first, last, who)))).flat(),
    enabled: on && enabled && spans.length > 0,
    retry: false,
    staleTime: 15_000,
  })
}

export function useLate(first: string, last: string, enabled: boolean) {
  const { on, scope } = useScope()
  return useQuery({ queryKey: [...ATTENDANCE_KEY, 'late', ...scope, first, last], queryFn: () => fetchLate(first, last), enabled: on && enabled, retry: false, staleTime: 15_000 })
}

export const lastThirty = (): { first: string; last: string } => {
  const last = istToday()
  return { first: addDays(last, -29), last }
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function useAttendanceWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; refused?: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e), refused: refusalOf(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: ATTENDANCE_KEY })
      }
    })
  return {
    punch: (body: PunchBody) => attempt(() => sendPunch(body)),
    place: (day: string, location: LocationCode) => attempt(() => setLocation(day, location)),
    correct: (body: CorrectionBody) => attempt(() => addCorrection(body)),
    decideCorrection: (id: string, decision: 'approved' | 'refused', note?: string) => attempt(() => decideCorrection(id, decision, note)),
    claimOvertime: (body: { work_on: string; minutes: number; reason: string }) => attempt(() => addOvertime(body)),
    decideOvertime: (id: string, decision: 'approved' | 'refused', note?: string) => attempt(() => decideOvertime(id, decision, note)),
    askSwap: (body: { cover_staff_member_id: string; work_on: string; reason: string }) => attempt(() => addSwap(body)),
    answerSwap: (id: string, agree: boolean) => attempt(() => respondSwap(id, agree)),
    decideSwap: (id: string, decision: 'approved' | 'refused', note?: string) => attempt(() => decideSwap(id, decision, note)),
    lateReason: (day: string, why: string) => attempt(() => addLateReason(day, why)),
    waive: (who: string, day: string, waived: boolean) => attempt(() => waiveLate(who, day, waived)),
    entry: (who: string, day: string, shift: string | null) => attempt(() => setEntry(who, day, shift)),
    pattern: (who: string, days: Record<string, string | null>) => attempt(() => setPattern(who, days)),
    addSite: (body: SiteBody & { name: string; latitude: number; longitude: number }) => attempt(() => addSite(body)),
    changeSite: (id: string, body: SiteBody) => attempt(() => changeSite(id, body)),
    removeSite: (id: string) => attempt(() => removeSite(id)),
    addShift: (body: ShiftBody & { code: string; name: string; starts_at: string; duration_minutes: number }) => attempt(() => addShift(body)),
    changeShift: (id: string, body: ShiftBody) => attempt(() => changeShift(id, body)),
    retireShift: (id: string) => attempt(() => retireShift(id)),
    settings: (body: WireSettings) => attempt(() => changeSettings(body)),
  }
}
