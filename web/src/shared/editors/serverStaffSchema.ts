import { z } from 'zod/mini'
import { EMAIL_ERROR, isEmail } from '@/shared/lib/forms'
import { currentDateFormat, isDate, iso, parseDate } from '@/shared/lib/format'
import { phoneIssue, phoneOut } from '@/domain/people/staff.map'
import type { StaffBody } from '@/domain/people/staff.api'

const text = z.string().check(z.trim())

const optionalDay = (what: string) =>
  z.string().check(z.refine((v) => !v.trim() || isDate(parseDate(v)), { error: () => `Write ${what} as ${currentDateFormat()}.` }))

const phone = z.string().check(z.refine((v) => phoneIssue(v) === null, { error: (issue) => phoneIssue(String(issue.input)) ?? '' }))

const email = z.string().check(z.trim(), z.refine((v) => !v || isEmail(v), { error: EMAIL_ERROR }))

export const serverStaffSchema = z.object({
  name: z.string().check(z.trim(), z.minLength(1, 'A name is required.')),
  mail: email,
  code: text,
  mob: phone,
  personal: email,
  addr: text,
  emgN: text,
  emgRel: text,
  emgMob: phone,
  doj: z.string().check(z.refine((v) => isDate(parseDate(v)), { error: () => `Write the date of joining as ${currentDateFormat()}.` })),
  dob: optionalDay('the date of birth'),
  cap: z.string().check(z.refine((v) => /^\d{1,3}$/.test(v.trim()) && Number(v) <= 200, { error: 'A whole number from 0 to 200.' })),
  dep: z.array(z.string()),
})

export type ServerStaffValues = z.output<typeof serverStaffSchema>

const dayOut = (v: string): string | null => (v.trim() ? iso(parseDate(v)) : null)

export function departmentsToSend(readable: boolean, before: readonly string[], after: readonly string[], toIds: (names: readonly string[]) => string[]): string[] | null {
  if (!readable) return null
  const same = before.length === after.length && after.every((n) => before.includes(n))
  return same ? null : toIds(after)
}

export function staffBodyFrom(v: ServerStaffValues, departmentIds: readonly string[] | null): StaffBody & { full_name: string; joined_on: string } {
  return {
    full_name: v.name,
    work_email: v.mail || null,
    employee_code: v.code || null,
    phone_e164: phoneOut(v.mob),
    personal_email: v.personal || null,
    address_note: v.addr || null,
    emergency_contact_name: v.emgN || null,
    emergency_contact_relation: v.emgRel || null,
    emergency_contact_phone_e164: phoneOut(v.emgMob),
    born_on: dayOut(v.dob),
    joined_on: iso(parseDate(v.doj)),
    daily_target_count: Number(v.cap),
    ...(departmentIds ? { department_ids: [...departmentIds] } : {}),
  }
}
