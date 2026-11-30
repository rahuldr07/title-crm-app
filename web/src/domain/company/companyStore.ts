import { PAYCFG } from '@/data/hrms'
import { DEPTLIST, PERMS, ROLELIST, STATUS, TENANTS } from '@/data/org'
import { STAFF } from '@/data/people'
import { CLIENTS } from '@/data/catalog'
import { BUDGET, SLA, type SlaRule } from '@/data/budget'
import { persistedStore } from '@/shared/lib/persisted'
import { CLOCK, NAMING, type ClockCfg, type NamingRow } from '@/data/workflow'
import type { Client, Dept, PayConfig, Perm, Person, Role, RoleEvent, SecondRole, Tenant } from '@/data/types'
import { OWNER_GRANTS, TEMPLATES } from '@/domain/auth/grants'
import type { DateFormat } from '@/shared/lib/format'
import type { Workflow } from './workflow'

export type { ClockCfg, NamingRow }

export type Budget = typeof BUDGET

export type Profile = Pick<Tenant, 'name' | 'state'> & { tz: string; dateFormat: DateFormat }

export type StatusRow = [string, [string, string]]

export interface CompanyState {
  pay: PayConfig
  profile: Profile
  depts: Dept[]
  statuses: StatusRow[]
  naming: NamingRow[]
  sla: SlaRule[]
  budget: Budget
  clock: ClockCfg
  staff: Person[]
  clients: Client[]
  roles: Role[]
  second?: Record<string, SecondRole>
  roleLog?: RoleEvent[]
  perms: Perm[]
  tenants: Tenant[]
  workflow?: Workflow
  asks?: Partial<Record<string, boolean>>
}

const FIRST = TENANTS[0]

export const SEEDED_TENANT_ID = FIRST?.id ?? ''

const SEED: CompanyState = {
  pay: PAYCFG,
  profile: { name: FIRST?.name ?? '', state: FIRST?.state ?? '', tz: 'India Standard Time', dateFormat: 'MM/DD/YYYY' },
  depts: DEPTLIST,
  statuses: Object.entries(STATUS),
  naming: NAMING,
  sla: SLA,
  budget: BUDGET,
  clock: CLOCK,
  staff: STAFF,
  clients: CLIENTS,
  roles: ROLELIST.map((r) => ({ ...r, g: r.id === 'admin' ? OWNER_GRANTS : TEMPLATES.find((t) => t.key === (r.id === 'lead' ? 'lead' : 'processor'))?.g })),
  second: {},
  roleLog: [],
  perms: PERMS,
  tenants: TENANTS,
}

export const companyStore = persistedStore<CompanyState>('company', SEED)

export const promisedSla = (): CompanyState['sla'] => SEED.sla

export const seededStatusName = (k: string): string | undefined => SEED.statuses.find(([x]) => x === k)?.[1][0]

export const keyOf = (n: string): string => n.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20) || 'perm'
