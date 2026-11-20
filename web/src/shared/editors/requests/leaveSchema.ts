import { z } from 'zod/mini'
import { leaveCheck } from '@/domain/leave/leave'
import { leaveUse } from '@/domain/attendance/month'
import { now } from '@/shared/lib/clock'
import { filled, numberFrom } from '@/shared/lib/forms'
import { currentDateFormat, isDate, parseDate } from '@/shared/lib/format'

const firstDay = (text: string): Date | null => (text.trim() ? parseDate(text) : null)

export function leaveSpan(from: string, days: number) {
  const typed = firstDay(from)
  const start = isDate(typed) ? typed : now()
  return { start, end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.ceil(days) - 1) }
}

export const leaveSchema = (personId: string, stageName: (key: string) => string) =>
  z
    .object({
      type: z.string(),
      days: numberFrom(parseFloat).check(z.gt(0, 'How long?')),
      from: z.string().check(z.refine((v) => { const d = firstDay(v); return !d || isDate(d) }, { error: () => `Write the first day as ${currentDateFormat()}.` })),
      reason: filled('Give a reason. Whoever approves it should not have to guess or ask.'),
      cover: z.string().check(z.trim()),
    })
    .check(
      z.superRefine(({ type, days, from, cover }, ctx) => {
        const { start, end } = leaveSpan(from, days)
        const used = leaveUse(start, end, days === 0.5)
        if (!used) ctx.issues.push({ code: 'custom', path: ['from'], input: from, message: 'There are no working days in these dates. Pick days you work.' })
        const check = leaveCheck(personId, type, used, start, end)
        if (check.blocked)
          ctx.issues.push({
            code: 'custom',
            path: ['from'],
            input: from,
            message: `This cannot be sent as it stands. ${stageName(check.cover?.dep ?? '')} would be left below the cover the policy requires. Pick different dates, or agree with someone to swap.`,
          })
        if (check.needReason && !cover)
          ctx.issues.push({
            code: 'custom',
            path: ['cover'],
            input: cover,
            message: 'Say how the department will manage. It is the question your approver would ask anyway, and answering it here saves a round trip.',
          })
      }),
    )
