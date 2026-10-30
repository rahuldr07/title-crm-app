import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Status = z.enum(['active', 'on_notice', 'left'])
const Origin = z.enum(['hired', 'added', 'imported'])
const PayField = z.enum(['pan', 'aadhaar', 'uan', 'esic_number', 'bank_account'])

const Staff = z.object({
  id: z.string(),
  full_name: z.string(),
  work_email: z.nullable(z.string()),
  employee_code: z.nullable(z.string()),
  employment_status: Status,
  origin: Origin,
  account_id: z.nullable(z.string()),
  account_status: z.nullable(z.string()),
  role_id: z.nullable(z.string()),
  department_ids: z.array(z.string()),
  phone_e164: z.nullable(z.string()),
  personal_email: z.nullable(z.string()),
  address_note: z.nullable(z.string()),
  emergency_contact_name: z.nullable(z.string()),
  emergency_contact_relation: z.nullable(z.string()),
  emergency_contact_phone_e164: z.nullable(z.string()),
  born_on: z.nullable(z.string()),
  joined_on: z.string(),
  left_on: z.nullable(z.string()),
  leaving_reason_note: z.nullable(z.string()),
  daily_target_count: z.number(),
  cleanup_requested_at: z.nullable(z.string()),
  cleanup_done_at: z.nullable(z.string()),
  created_at: z.string(),
})

const Department = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  short_code: z.nullable(z.string()),
  pipeline_position: z.nullable(z.number()),
  qc_of_department_id: z.nullable(z.string()),
  is_auto_assigned: z.boolean(),
  is_builtin: z.boolean(),
  description: z.nullable(z.string()),
  people: z.number(),
})

const Role = z.object({
  id: z.string(),
  key: z.nullable(z.string()),
  name: z.string(),
  description: z.nullable(z.string()),
  built_in: z.boolean(),
  members: z.number(),
  capabilities: z.array(z.string()),
})

const Capability = z.object({
  key: z.string(),
  description: z.string(),
  default_roles: z.array(z.string()),
  needs_passkey: z.boolean(),
})

const Pay = z.object({
  staff_member_id: z.string(),
  has: z.record(z.string(), z.boolean()),
  bank_ifsc: z.nullable(z.string()),
  bank_account_name: z.nullable(z.string()),
  tax_regime: z.enum(['new', 'old']),
  annual_ctc: z.string(),
  ctc_effective_on: z.nullable(z.string()),
})

const Revealed = z.object({ field: PayField, value: z.string() })

const Invited = z.object({ staff: Staff, expires_at: z.string() })

export type WireStaff = z.infer<typeof Staff>
export type WireDepartment = z.infer<typeof Department>
export type WireRole = z.infer<typeof Role>
export type WireCapability = z.infer<typeof Capability>
export type WirePay = z.infer<typeof Pay>
export type PayField = z.infer<typeof PayField>

export async function fetchStaff(): Promise<WireStaff[]> {
  const all: WireStaff[] = []
  for (let after = ''; ; ) {
    const rows = await http.get(`/staff?include_left=true${after}`, { schema: z.array(Staff) })
    all.push(...rows)
    const last = rows[rows.length - 1]
    if (rows.length < 200 || !last) return all.reverse()
    after = `&before_at=${encodeURIComponent(last.created_at)}&before_id=${last.id}`
  }
}
export const fetchDepartments = () => http.get('/departments', { schema: z.array(Department) })
export const fetchRoles = () => http.get('/permissions/roles', { schema: z.array(Role) })
export const fetchCapabilities = () => http.get('/permissions/capabilities', { schema: z.array(Capability) })
export const fetchPay = (id: string) => http.get(`/staff/${id}/pay`, { schema: Pay })

export interface StaffBody {
  full_name?: string
  work_email?: string | null
  employee_code?: string | null
  phone_e164?: string | null
  personal_email?: string | null
  address_note?: string | null
  emergency_contact_name?: string | null
  emergency_contact_relation?: string | null
  emergency_contact_phone_e164?: string | null
  born_on?: string | null
  joined_on?: string
  daily_target_count?: number
  department_ids?: string[]
}

export const addStaff = (body: StaffBody & { full_name: string; joined_on: string }) => http.post('/staff/add', body, { schema: Staff })
export const changeStaff = (id: string, body: StaffBody) => http.post(`/staff/${id}/change`, body, { schema: Staff })
export const inviteStaff = (id: string, roleId: string | null) =>
  http.post(`/staff/${id}/invite`, roleId ? { role_id: roleId } : {}, { schema: Invited })
export const assignRole = (id: string, roleId: string) => http.post(`/staff/${id}/role`, { role_id: roleId }, { schema: Staff })
export const putOnNotice = (id: string, reason: string) => http.post(`/staff/${id}/notice`, { reason }, { schema: Staff })
export const recordLeaving = (id: string, leftOn: string, reason: string) =>
  http.post(`/staff/${id}/leave`, { left_on: leftOn, reason }, { schema: Staff })
export const reactivateStaff = (id: string) => http.post(`/staff/${id}/reactivate`, undefined, { schema: Staff })

export interface PayBody {
  pan?: string | null
  aadhaar?: string | null
  uan?: string | null
  esic_number?: string | null
  bank_account?: string | null
  bank_ifsc?: string | null
  bank_account_name?: string | null
  tax_regime?: 'new' | 'old'
  annual_ctc?: string
  ctc_effective_on?: string
}

export const setPay = (id: string, body: PayBody) => http.post(`/staff/${id}/pay/set`, body, { schema: Pay })
export const revealPay = (id: string, field: PayField) => http.post(`/staff/${id}/pay/reveal`, { field }, { schema: Revealed })

export interface DepartmentBody {
  name?: string
  description?: string | null
  is_auto_assigned?: boolean
  qc_of_department_id?: string | null
}

export const addDepartment = (body: DepartmentBody & { name: string }) => http.post('/departments/add', body, { schema: Department })
export const changeDepartment = (id: string, body: DepartmentBody) => http.post(`/departments/${id}/change`, body, { schema: Department })
export const removeDepartment = (id: string) => http.post(`/departments/${id}/remove`)

export const addRole = (body: { name: string; description?: string | null }) => http.post('/permissions/roles/add', body, { schema: Role })
export const changeRole = (id: string, body: { name?: string; description?: string | null }) =>
  http.post(`/permissions/roles/${id}/change`, body, { schema: Role })
export const removeRole = (id: string) => http.post(`/permissions/roles/${id}/remove`)

export const stepUpWithPassword = (password: string) => http.post('/auth/step-up/password', { password }, { probe: true, schema: z.object({ until: z.string() }) })
export const stepUpWithCode = (code: string) => http.post('/auth/step-up/totp', { code }, { probe: true, schema: z.object({ until: z.string() }) })
export const stepUpWithRecovery = (code: string) => http.post('/auth/step-up/recovery-code', { code }, { probe: true, schema: z.object({ until: z.string() }) })

const ImportReport = z.object({
  dry_run: z.boolean(),
  created: z.number(),
  errors: z.number(),
  header_errors: z.array(z.string()),
  rows: z.array(z.object({ line: z.number(), ok: z.boolean(), errors: z.array(z.string()) })),
  staff_ids: z.array(z.string()),
})

export type WireImportReport = z.infer<typeof ImportReport>

export const importStaff = (csv: string, dryRun: boolean) => http.post('/staff/import', { csv, dry_run: dryRun }, { schema: ImportReport })
