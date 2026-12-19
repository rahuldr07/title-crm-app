import { dayLabel } from '@/shared/lib/ist'

export const flowTitle = (day: string, today: string): string => (day === today ? 'Where today’s work went' : `Where the work went on ${dayLabel(day)}`)
