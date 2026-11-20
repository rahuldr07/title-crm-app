import { z } from 'zod/mini'
import { currentDateFormat, isDate, parseDate } from '@/shared/lib/format'

const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/

const time = z.string().check(z.trim(), z.refine((v) => !v || TIME.test(v), { error: 'Write the time as 24-hour HH:MM, like 15:30.' }))

export const correctionSchema = z
  .object({
    day: z.string().check(z.refine((v) => isDate(parseDate(v)), { error: () => `Write the day as ${currentDateFormat()}.` })),
    inAt: time,
    outAt: time,
    ask: z.string().check(z.trim()),
    place: z.string(),
  })
  .check(
    z.refine((v) => !!(v.inAt || v.outAt || v.ask || v.place), {
      path: ['inAt'],
      error: 'Give the right check-in or check-out time, where you worked, or what happened.',
    }),
  )

export const correctionAsk = (v: { inAt: string; outAt: string; ask: string }): string =>
  [v.inAt ? `In ${v.inAt}` : '', v.outAt ? `Out ${v.outAt}` : '', v.ask].filter(Boolean).join(' · ')
