import { z } from 'zod/mini'
import { numberFrom, yes } from '@/shared/lib/forms'
import { currentDateFormat, isDate, parseDate, usDate } from '@/shared/lib/format'
import { staffIssues } from '@/domain/people/people'
import type { Person } from '@/data/types'

const text = z.string().check(z.trim())

export const staffSchema = (staff: readonly Person[], id: string | undefined, rec: Person | undefined) =>
  z
    .object({
      name: text,
      mail: z.string().check(z.trim(), z.toLowerCase()),
      r: z.string(),
      cap: numberFrom((v) => Math.max(0, parseInt(v, 10))),
      avail: z.custom<Person['avail']>(),
      active: yes,
      dep: z.array(z.string()),
      mob: text,
      addr: text,
      emgN: text,
      emgRel: text,
      emgMob: text,
      ctc: z.string(),
      workState: z.string(),
      doj: z.pipe(
        z.string().check(
          z.refine((v) => !v.trim() || isDate(parseDate(v)), { error: () => `Write the date of joining as ${currentDateFormat()}.` }),
        ),
        z.transform((v) => (v.trim() ? usDate(parseDate(v)) : '')),
      ),
      acct: z.string(),
      ifsc: z.string(),
      pan: z.string().check(z.trim(), z.toUpperCase()),
      uan: text,
      esicNo: text,
      aadhaar: text,
    })
    .check(
      z.superRefine((v, ctx) => {
        for (const [path, message] of staffIssues(v, staff, id, rec)) ctx.addIssue({ code: 'custom', path: [path], input: v[path], message })
      }),
    )

export type StaffValues = z.output<ReturnType<typeof staffSchema>>
