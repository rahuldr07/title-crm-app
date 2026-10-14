import { companyStore, type CompanyState } from '@/domain/company/companyStore'
import { createStore, useStore } from '@/shared/lib/store'
import type { WireDepartment, WireRole } from './staff.api'
import type { Dept, Perm, Person, Role } from '@/data/types'

export interface StaffCaps {
  viewStaff: boolean
  manageStaff: boolean
  invite: boolean
  viewDepartments: boolean
  manageDepartments: boolean
  viewRoles: boolean
  manageRoles: boolean
  viewPay: boolean
  managePay: boolean
}

export type StaffSlice = 'staff' | 'departments' | 'roles' | 'capabilities'

export interface ServerStaff {
  staff: Person[] | null
  depts: Dept[] | null
  roles: Role[] | null
  perms: Perm[] | null
  wireDepartments: WireDepartment[]
  wireRoles: WireRole[]
  caps: StaffCaps
  unread: StaffSlice[]
}

interface Book extends Omit<ServerStaff, 'staff' | 'depts' | 'roles' | 'perms'> {
  server: boolean
}

export const NO_STAFF_CAPS: StaffCaps = {
  viewStaff: false,
  manageStaff: false,
  invite: false,
  viewDepartments: false,
  manageDepartments: false,
  viewRoles: false,
  manageRoles: false,
  viewPay: false,
  managePay: false,
}

type Seeded = Pick<CompanyState, 'staff' | 'depts' | 'roles' | 'perms'>

let seeded: Seeded | null = null

const store = createStore<Book>({ server: false, wireDepartments: [], wireRoles: [], caps: NO_STAFF_CAPS, unread: [] })

export const useStaffBook = (): Book => useStore(store)

export const currentStaffBook = (): Book => store.get()

export function setServerStaff(next: ServerStaff): void {
  const { staff, depts, roles, perms, ...rest } = next
  if (!store.get().server) {
    const held = companyStore.get()
    seeded = { staff: held.staff, depts: held.depts, roles: held.roles, perms: held.perms }
  }
  store.set({ server: true, ...rest })
  companyStore.update((prev) => ({
    ...prev,
    staff: staff ?? prev.staff,
    depts: depts ?? prev.depts,
    roles: roles ?? prev.roles,
    perms: perms ?? prev.perms,
  }))
}

export function leaveServerStaff(): void {
  if (!store.get().server) return
  store.reset()
  const back = seeded
  seeded = null
  if (back) companyStore.update((prev) => ({ ...prev, ...back }))
}

const DENIED = (doing: string, capability: string) =>
  `${doing} needs the “${capability}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`

const KEYS: Record<keyof StaffCaps, string> = {
  viewStaff: 'people.view',
  manageStaff: 'people.manage',
  invite: 'auth.accounts.invite',
  viewDepartments: 'departments.view',
  manageDepartments: 'departments.manage',
  viewRoles: 'permissions.view',
  manageRoles: 'permissions.manage',
  viewPay: 'people.pay.view',
  managePay: 'people.pay.manage',
}

const NEEDS: Record<keyof StaffCaps, StaffSlice[]> = {
  viewStaff: [],
  manageStaff: ['staff', 'departments'],
  invite: ['staff'],
  viewDepartments: [],
  manageDepartments: ['departments'],
  viewRoles: [],
  manageRoles: ['roles'],
  viewPay: [],
  managePay: [],
}

export function staffRefusalOf(book: Pick<Book, 'server' | 'caps' | 'unread'>, capability: keyof StaffCaps, doing: string): string | null {
  if (!book.caps[capability]) return DENIED(doing, KEYS[capability])
  if (book.server && NEEDS[capability].some((s) => book.unread.includes(s)))
    return `${doing} is off. Part of the people records could not be read from the server, so changes here are off. Reload to try again.`
  return null
}

export const staffRefusal = (capability: keyof StaffCaps, doing: string): string | null => staffRefusalOf(store.get(), capability, doing)
