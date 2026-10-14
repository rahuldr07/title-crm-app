import { clockOk } from './attendance.map'
import type { WireSettings } from './attendance.api'

const whole = (v: string, lo: number, hi: number): boolean => /^\d+$/.test(v.trim()) && Number(v) >= lo && Number(v) <= hi

export interface SiteInput {
  name: string
  latitude: string
  longitude: string
  radius: string
}

export function siteProblem(v: SiteInput): string | null {
  if (!v.name.trim()) return 'A site needs a name.'
  const lat = Number(v.latitude)
  const lng = Number(v.longitude)
  if (!v.latitude.trim() || !Number.isFinite(lat) || lat < -90 || lat > 90) return 'Latitude is a number between −90 and 90.'
  if (!v.longitude.trim() || !Number.isFinite(lng) || lng < -180 || lng > 180) return 'Longitude is a number between −180 and 180.'
  if (!whole(v.radius, 10, 10000)) return 'The radius is whole metres, from 10 to 10,000.'
  return null
}

export const siteBody = (v: SiteInput) => ({ name: v.name.trim(), latitude: Number(v.latitude), longitude: Number(v.longitude), radius_metres: Number(v.radius) })

export interface ShiftInput {
  code: string
  name: string
  starts: string
  minutes: string
}

export function shiftProblem(v: ShiftInput, existing: boolean): string | null {
  if (!existing && !/^[a-z][a-z0-9_]{1,39}$/.test(v.code.trim())) return 'The code is 2 to 40 lower case letters, digits or underscores, starting with a letter.'
  if (!v.name.trim()) return 'A shift needs a name.'
  if (!clockOk(v.starts)) return 'Write the start as hours and minutes, like 09:30.'
  if (!whole(v.minutes, 60, 960)) return 'The length is whole minutes, from 60 to 960.'
  return null
}

export const shiftBody = (v: ShiftInput) => ({ code: v.code.trim(), name: v.name.trim(), starts_at: v.starts.trim(), duration_minutes: Number(v.minutes) })

export interface SettingsInput {
  grace: string
  otMin: string
  otCap: string
  approval: boolean
  rate: string
}

export function settingsProblem(v: SettingsInput): string | null {
  if (!whole(v.grace, 0, 120)) return 'Grace is whole minutes, from 0 to 120.'
  if (!whole(v.otMin, 1, 240)) return 'The shortest overtime claim is whole minutes, from 1 to 240.'
  if (!whole(v.otCap, 0, 100000)) return 'The monthly cap is whole minutes, from 0 to 100,000.'
  if (!/^\d+(\.\d{1,2})?$/.test(v.rate.trim()) || Number(v.rate) < 100 || Number(v.rate) > 1000) return 'Overtime pays between 100% and 1000% of the ordinary rate.'
  return null
}

export const settingsBody = (v: SettingsInput): WireSettings => ({
  late_grace_minutes: Number(v.grace),
  overtime_min_minutes: Number(v.otMin),
  overtime_monthly_cap_minutes: Number(v.otCap),
  overtime_needs_approval: v.approval,
  overtime_rate_bps: Math.round(Number(v.rate) * 100),
})
