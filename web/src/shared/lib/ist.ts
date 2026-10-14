import { fmtDate } from './format'

const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })

const CLOCK = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })

const WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' })

export const istDay = (at: Date): string => DAY.format(at)

export const istClock = (instant: string | Date): string => CLOCK.format(typeof instant === 'string' ? new Date(instant) : instant)

export const istWeekday = (at: Date): string => WEEKDAY.format(at)

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const at = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + n))
  return at.toISOString().slice(0, 10)
}

export function dayDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

export const dayWeekday = (day: string): number => dayDate(day).getDay()

export const dayLabel = (day: string): string => fmtDate(dayDate(day))

export function istStamp(instant: string): string {
  const at = new Date(instant)
  return `${dayLabel(istDay(at))} ${istClock(at)} IST`
}
