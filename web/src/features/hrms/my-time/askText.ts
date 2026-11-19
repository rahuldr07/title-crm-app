import { hm } from '@/domain/attendance/workingDay'
import { fmtDate, isDate, parseDate } from '@/shared/lib/format'

const dayText = (typed: string): string => {
  const day = typed.trim() ? parseDate(typed) : null
  return isDate(day) ? fmtDate(day) : 'a day you have not picked yet'
}

export const correctionText = (day: string, ask: string): string =>
  `A correction to ${dayText(day)}${ask.trim() ? `: ${ask.trim()}` : ''}`

export const overtimeText = (date: string, minutes: number): string =>
  `${Number.isFinite(minutes) && minutes > 0 ? hm(minutes) : 'No time yet'} of overtime on ${dayText(date)}`

export const swapText = (to: string | undefined, date: string): string =>
  `${to ?? 'Someone'} works your shift on ${dayText(date)}`
