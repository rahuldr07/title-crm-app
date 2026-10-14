import type { Dept, Perm, Person, Role } from '@/data/types'
import type { WireCapability, WireDepartment, WireRole, WireStaff } from './staff.api'

export const usDay = (iso: string | null): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '')
  return m ? `${m[2]}/${m[3]}/${m[1]}` : ''
}

export const isoDay = (us: string): string => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(us.trim())
  return m ? `${m[3]}-${(m[1] ?? '').padStart(2, '0')}-${(m[2] ?? '').padStart(2, '0')}` : ''
}

export const deptFrom = (w: WireDepartment, byId: ReadonlyMap<string, string>): Dept => ({
  id: w.id,
  n: w.name,
  desc: w.description ?? '',
  auto: w.is_auto_assigned,
  pair: w.qc_of_department_id ? (byId.get(w.qc_of_department_id) ?? null) : null,
  qc: w.qc_of_department_id !== null,
  builtin: w.is_builtin,
})

export const deptNames = (list: readonly WireDepartment[]): Map<string, string> => new Map(list.map((d) => [d.id, d.name]))

export const roleFrom = (w: WireRole): Role => ({
  id: w.id,
  n: w.name,
  desc: w.description ?? '',
  lock: w.built_in,
  p: w.capabilities,
})

export const permFrom = (w: WireCapability): Perm => ({ k: w.key, n: w.description, sys: true })

const STATUS_LEFT = 'left'

const NO_EMERGENCY = { n: '', rel: '', mob: '' }

export function personFrom(w: WireStaff, names: ReadonlyMap<string, string>, fallbackRole: string, seePersonal = true): Person {
  const mine = seePersonal
  return {
    id: w.id,
    n: w.full_name,
    dep: w.department_ids.flatMap((id) => {
      const name = names.get(id)
      return name ? [name] : []
    }),
    r: w.role_id ?? fallbackRole,
    cap: w.daily_target_count,
    open: 0,
    avail: 'ok',
    active: w.employment_status !== STATUS_LEFT,
    shift: '',
    mob: mine ? (w.phone_e164 ?? '') : '',
    addr: mine ? (w.address_note ?? '') : '',
    emg: mine ? { n: w.emergency_contact_name ?? '', rel: w.emergency_contact_relation ?? '', mob: w.emergency_contact_phone_e164 ?? '' } : NO_EMERGENCY,
    aadhaar: '',
    doj: usDay(w.joined_on),
    dob: mine ? usDay(w.born_on) : '',
    pan: '',
    uan: '',
    esicNo: '',
    bank: { acct: '', ifsc: '', name: '' },
    e: w.work_email ?? '',
    conflict: false,
    srv: {
      accountId: w.account_id,
      accountStatus: w.account_status,
      status: w.employment_status,
      origin: w.origin,
      code: w.employee_code,
      born: mine ? w.born_on : null,
      joined: w.joined_on,
      left: w.left_on,
      leftReason: w.leaving_reason_note,
      roleId: w.role_id,
      personalEmail: mine ? w.personal_email : null,
    },
  }
}

export const statusText = (p: Pick<Person, 'srv' | 'active'>): string =>
  p.srv?.status === 'on_notice' ? 'On notice' : p.srv?.status === 'left' ? 'Left' : p.active === false ? 'Disabled' : 'Active'

export function phoneIssue(value: string): string | null {
  const v = value.replace(/[\s-]/g, '')
  if (!v) return null
  return /^\+[1-9][0-9]{7,14}$/.test(v) ? null : 'Write the number with its country code, like +919876543210.'
}

export const phoneOut = (value: string): string | null => value.replace(/[\s-]/g, '') || null
