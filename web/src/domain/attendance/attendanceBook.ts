import { setStaffZone } from '@/shared/lib/ist'
import { createStore, useStore } from '@/shared/lib/store'
import type { WireCorrection, WireOvertime, WireSettings, WireShift, WireSite, WireSwap, WireToday } from './attendance.api'

export type AttendanceSlice = 'today' | 'sites' | 'shifts' | 'settings' | 'corrections' | 'overtime' | 'swaps'

export interface AttendanceCaps {
  punch: boolean
  view: boolean
  manage: boolean
  corrections: boolean
  overtime: boolean
  swaps: boolean
}

export const NO_ATTENDANCE_CAPS: AttendanceCaps = { punch: false, view: false, manage: false, corrections: false, overtime: false, swaps: false }

export interface AttendanceBook {
  server: boolean
  today: WireToday | null
  noRecord: boolean
  sites: WireSite[]
  shifts: WireShift[]
  settings: WireSettings | null
  corrections: WireCorrection[]
  overtime: WireOvertime[]
  swaps: WireSwap[]
  caps: AttendanceCaps
  unread: AttendanceSlice[]
}

const OFF: AttendanceBook = {
  server: false,
  today: null,
  noRecord: false,
  sites: [],
  shifts: [],
  settings: null,
  corrections: [],
  overtime: [],
  swaps: [],
  caps: NO_ATTENDANCE_CAPS,
  unread: [],
}

const store = createStore<AttendanceBook>(OFF)

export const useAttendanceBook = (): AttendanceBook => useStore(store)

export const setServerAttendance = (next: Omit<AttendanceBook, 'server'>): void => {
  if (next.today) setStaffZone(next.today.staff_tz)
  store.set({ server: true, ...next })
}

export function leaveServerAttendance(): void {
  if (store.get().server) store.reset()
}

const DENIED = (doing: string, capability: string) =>
  `${doing} needs the “${capability}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`

export function attendanceRefusal(
  book: Pick<AttendanceBook, 'server' | 'caps' | 'unread' | 'noRecord'>,
  doing: string,
  needs: keyof AttendanceCaps,
  slice?: AttendanceSlice,
): string | null {
  const key: Record<keyof AttendanceCaps, string> = {
    punch: 'attendance.punch',
    view: 'attendance.view',
    manage: 'attendance.manage',
    corrections: 'attendance.approve_corrections',
    overtime: 'attendance.approve_overtime',
    swaps: 'attendance.approve_swaps',
  }
  if (!book.caps[needs]) return DENIED(doing, key[needs])
  if (needs === 'punch' && book.noRecord) return `${doing} is off. Your account has no staff record yet, so there is no time clock for it. A company admin can link one under Company, Staff.`
  if (slice && book.unread.includes(slice)) return `${doing} is off. That part of attendance could not be read from the server, so changes to it are off. Reload to try again.`
  return null
}
