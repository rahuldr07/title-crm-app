import { currentDateFormat, fmtDate } from './format'

const FALLBACK_ZONE = 'Asia/Kolkata'

let staffZone = FALLBACK_ZONE

const dayFormat = (zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })

const clockFormat = (zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true })

let DAY = dayFormat(staffZone)

let CLOCK = clockFormat(staffZone)

export function setStaffZone(zone: string): void {
  if (zone === staffZone) return
  try {
    DAY = dayFormat(zone)
    CLOCK = clockFormat(zone)
    staffZone = zone
  } catch {
    staffZone = FALLBACK_ZONE
    DAY = dayFormat(FALLBACK_ZONE)
    CLOCK = clockFormat(FALLBACK_ZONE)
  }
}

export const staffZoneName = (): string => staffZone

export const zoneLabel = (): string => (staffZone === 'UTC' ? 'UTC' : staffZone === FALLBACK_ZONE ? 'IST' : staffZone)

export const istDay = (at: Date): string => DAY.format(at)

export const istClock = (instant: string | Date): string => CLOCK.format(typeof instant === 'string' ? new Date(instant) : instant)

export function zoneOffset(day: string, hhmm: string, zone: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const [h, min] = hhmm.split(':').map(Number)
  const wall = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, h ?? 0, min ?? 0)
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(wall))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  const shown = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
  const minutes = Math.round((shown - wall) / 60_000)
  const sign = minutes < 0 ? '-' : '+'
  const abs = Math.abs(minutes)
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const at = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + n))
  return at.toISOString().slice(0, 10)
}

export function dayDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

export const dayLabel = (day: string): string => fmtDate(dayDate(day))

export function istStamp(instant: string): string {
  const at = new Date(instant)
  return `${dayLabel(istDay(at))} ${istClock(at)} ${zoneLabel()}`
}

const IST_STAMP = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function istInstant(iso: string): string {
  const parts = Object.fromEntries(IST_STAMP.formatToParts(new Date(iso)).map((p) => [p.type, p.value]))
  const day = currentDateFormat() === 'DD/MM/YYYY' ? `${parts.day}/${parts.month}/${parts.year}` : `${parts.month}/${parts.day}/${parts.year}`
  return `${day} ${parts.hour}:${parts.minute} IST`
}

export function istMinutes(instant: string | Date): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: staffZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(
    typeof instant === 'string' ? new Date(instant) : instant,
  )
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return get('hour') * 60 + get('minute')
}
