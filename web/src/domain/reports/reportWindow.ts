import { addDays } from '@/shared/lib/ist'
import type { ReportWindow } from './reports.api'

export type ReportDays = '7' | '30' | '90'

export const REPORT_DAYS: readonly (readonly [ReportDays, string])[] = [
  ['7', 'Last 7 days'],
  ['30', 'Last 30 days'],
  ['90', 'Last 90 days'],
]

export const reportWindow = (days: ReportDays, today: string): ReportWindow =>
  days === '90' ? {} : { since: addDays(today, 1 - Number(days)), until: today }
