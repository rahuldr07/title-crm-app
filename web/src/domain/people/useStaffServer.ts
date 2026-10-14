import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import {
  addDepartment,
  addRole,
  addStaff,
  assignRole,
  changeDepartment,
  changeRole,
  changeStaff,
  fetchCapabilities,
  fetchDepartments,
  fetchRoles,
  fetchStaff,
  importStaff,
  inviteStaff,
  putOnNotice,
  reactivateStaff,
  recordLeaving,
  removeDepartment,
  removeRole,
  setPay,
  type DepartmentBody,
  type PayBody,
  type StaffBody,
  type WireCapability,
  type WireDepartment,
  type WireRole,
  type WireStaff,
} from './staff.api'
import { deptFrom, deptNames, permFrom, personFrom, roleFrom } from './staff.map'
import { currentStaffBook, leaveServerStaff, setServerStaff, type StaffCaps, type StaffSlice } from './staffBook'

const KEY = ['staff-book']

const queue = createWriteQueue()

export const useStaffWritesPending = queue.usePending

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

const capsOf = (held: readonly string[]): StaffCaps => ({
  viewStaff: held.includes('people.view'),
  manageStaff: held.includes('people.manage'),
  invite: held.includes('auth.accounts.invite'),
  viewDepartments: held.includes('departments.view'),
  manageDepartments: held.includes('departments.manage'),
  viewRoles: held.includes('permissions.view'),
  manageRoles: held.includes('permissions.manage'),
  viewPay: held.includes('people.pay.view'),
  managePay: held.includes('people.pay.manage'),
})

interface Loaded {
  staff: WireStaff[] | null
  departments: WireDepartment[] | null
  roles: WireRole[] | null
  capabilities: WireCapability[] | null
  unread: StaffSlice[]
}

type Read<T> = { ok: true; value: T } | { ok: false }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const }),
  )

export function useStaffServer(): void {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated'
  const caps = capsOf(account?.capabilities ?? [])

  const load = async (): Promise<Loaded> => {
    const [staff, departments, roles, capabilities] = await Promise.all([
      caps.viewStaff ? read(fetchStaff()) : null,
      caps.viewDepartments ? read(fetchDepartments()) : null,
      caps.viewRoles ? read(fetchRoles()) : null,
      caps.viewRoles ? read(fetchCapabilities()) : null,
    ])
    const unread: StaffSlice[] = []
    if (staff && !staff.ok) unread.push('staff')
    if (departments && !departments.ok) unread.push('departments')
    if (roles && !roles.ok) unread.push('roles')
    if (capabilities && !capabilities.ok) unread.push('capabilities')
    return {
      staff: staff?.ok ? staff.value : null,
      departments: departments?.ok ? departments.value : null,
      roles: roles?.ok ? roles.value : null,
      capabilities: capabilities?.ok ? capabilities.value : null,
      unread,
    }
  }

  const book = useQuery({
    queryKey: [...KEY, account?.account_id, account?.tenant_id, caps.viewStaff, caps.viewDepartments, caps.viewRoles],
    queryFn: load,
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })

  const { data, error, isPending } = book
  useEffect(() => {
    if (on && data) {
      const names = deptNames(data.departments ?? [])
      const mayHold = (accountId: string | null) => caps.manageStaff || (accountId !== null && accountId === account?.account_id)
      const fallback = data.roles?.find((r) => r.key === 'staff')?.id ?? data.roles?.[0]?.id ?? ''
      setServerStaff({
        staff: data.staff ? data.staff.map((s) => personFrom(s, names, fallback, mayHold(s.account_id))) : null,
        depts: data.departments ? data.departments.map((d) => deptFrom(d, names)) : null,
        roles: data.roles ? data.roles.map(roleFrom) : null,
        perms: data.capabilities ? data.capabilities.map(permFrom) : null,
        wireDepartments: data.departments ?? [],
        wireRoles: data.roles ?? [],
        caps,
        unread: data.unread,
      })
    } else if (!on || error || isPending) {
      leaveServerStaff()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, account?.account_id, caps.viewStaff, caps.manageStaff, caps.viewDepartments, caps.viewRoles, caps.viewPay])
}

const deptIdOf = (name: string): string | undefined => currentStaffBook().wireDepartments.find((d) => d.name === name)?.id

export const departmentIds = (names: readonly string[]): string[] => names.flatMap((n) => {
  const id = deptIdOf(n)
  return id ? [id] : []
})

export function useStaffWrites() {
  const queryClient = useQueryClient()
  const refetch = async () => {
    await queryClient.invalidateQueries({ queryKey: KEY })
    await queryClient.invalidateQueries({ queryKey: ['staff-pay'] })
  }

  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T; code?: string }> =>
    queue.run(async () => {
      try {
        const value = await work()
        return { error: null, value }
      } catch (e) {
        return { error: reason(e), ...(e instanceof AppError && e.code ? { code: e.code } : {}) }
      } finally {
        await refetch()
      }
    })

  const plain = (work: () => Promise<unknown>) => attempt(work)

  return {
    add: (body: StaffBody & { full_name: string; joined_on: string }) => plain(() => addStaff(body)),
    change: (id: string, body: StaffBody) => plain(() => changeStaff(id, body)),
    importCsv: (csv: string, dryRun: boolean) => attempt(() => importStaff(csv, dryRun)),
    invite: (id: string, role: string | null) => attempt(() => inviteStaff(id, role)),
    setRole: (id: string, role: string) => plain(() => assignRole(id, role)),
    notice: (id: string, why: string) => plain(() => putOnNotice(id, why)),
    leave: (id: string, on: string, why: string) => plain(() => recordLeaving(id, on, why)),
    reactivate: (id: string) => plain(() => reactivateStaff(id)),
    pay: (id: string, body: PayBody) => plain(() => setPay(id, body)),
    addDept: (body: DepartmentBody & { name: string }) => plain(() => addDepartment(body)),
    changeDept: (id: string, body: DepartmentBody) => plain(() => changeDepartment(id, body)),
    removeDept: (id: string) => attempt(() => removeDepartment(id)),
    addRole: (body: { name: string; description?: string | null }) => plain(() => addRole(body)),
    changeRole: (id: string, body: { name?: string; description?: string | null }) => plain(() => changeRole(id, body)),
    removeRole: (id: string) => attempt(() => removeRole(id)),
  }
}
