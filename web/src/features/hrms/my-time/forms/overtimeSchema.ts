import { z } from 'zod/mini'
import { MAX_OVERTIME_MINUTES } from '@/domain/payroll/overtime'
import { now } from '@/shared/lib/clock'
import { iso, parseDate, toIst } from '@/shared/lib/format'
import { filled, numberFrom } from '@/shared/lib/forms'

export const MIN_MINUTES = 15

const notAhead = (v: string) => {
  const day = parseDate(v)
  return Number.isNaN(day.getTime()) || iso(day) <= iso(toIst(now()))
}

export const overtimeSchema = z.object({
  date: z.string().check(z.trim(), z.refine(notAhead, 'Overtime is claimed for a day already worked, not one ahead.')),
  minutes: numberFrom((v) => parseInt(v, 10)).check(z.gte(MIN_MINUTES, 'At least fifteen minutes.'), z.lte(MAX_OVERTIME_MINUTES, 'At most eight hours in one claim.')),
  why: filled('A reason — what would not have been done otherwise.'),
})
