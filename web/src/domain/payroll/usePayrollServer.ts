import { useEffect } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { useStepUp } from '@/shared/editors/StepUp'
import {
  addAdjustment,
  approveRun,
  approveSettlement,
  bankFile,
  changeSettings,
  confirmRate,
  createRun,
  createSettlement,
  deleteRun,
  discardSettlement,
  ecrFile,
  esiFile,
  fetchCost,
  fetchMine,
  fetchMyPayslip,
  fetchPayslip,
  fetchRates,
  fetchRegister,
  fetchRegisterCsv,
  fetchRun,
  fetchRuns,
  fetchSettings,
  fetchSettlements,
  fetchStructures,
  form138,
  paySettlement,
  previewSettings,
  previewSettlement,
  publishRun,
  removeAdjustment,
  setStructure,
  type AdjustmentBody,
  type PreviewBody,
  type SettingsBody,
  type SettlementBody,
  type StructureBody,
} from './payroll.api'
import { leavePayrollServer, setServerPayroll, type PayrollCaps, type PayrollSlice } from './payrollBook'

const PAYROLL_KEY = ['payroll']

const queue = createWriteQueue()

export const usePayrollWritesPending = queue.usePending

const capsOf = (held: readonly string[]): PayrollCaps => ({
  view: held.includes('payroll.view'),
  manage: held.includes('payroll.manage'),
  approve: held.includes('payroll.approve'),
  publish: held.includes('payroll.publish'),
  own: held.includes('payslips.own'),
  pay: held.includes('people.pay.view'),
})

type Read<T> = { ok: true; value: T } | { ok: false }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const }),
  )

export function usePayrollServer(): void {
  const { account, authState } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const on = account !== null && authState === 'authenticated' && (caps.view || caps.own)

  const q = useQuery({
    queryKey: [...PAYROLL_KEY, 'book', account?.account_id, account?.tenant_id, on, caps.view, caps.own],
    queryFn: async () => {
      const [runs, mine] = await Promise.all([caps.view ? read(fetchRuns()) : null, caps.own ? read(fetchMine()) : null])
      const unread: PayrollSlice[] = []
      if (runs && !runs.ok) unread.push('runs')
      if (mine && !mine.ok) unread.push('mine')
      return { runs: runs?.ok ? runs.value : [], mine: mine?.ok ? mine.value : [], unread }
    },
    enabled: on,
    retry: false,
    staleTime: 20_000,
  })

  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerPayroll({ ...data, caps })
    else if (on && error) setServerPayroll({ runs: [], mine: [], caps, unread: ['runs', 'mine'] })
    else if (!on || isPending) leavePayrollServer()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, caps.view, caps.manage, caps.approve, caps.publish, caps.own, caps.pay])
}

function useScoped<T>(key: readonly unknown[], enabled: boolean, load: () => Promise<T>, staleTime = 15_000) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && enabled
  return useQuery({
    queryKey: [...PAYROLL_KEY, ...key, account?.account_id, account?.tenant_id],
    queryFn: load,
    enabled: on,
    retry: false,
    staleTime,
  })
}

export const usePayrollRun = (id: string | undefined) => useScoped(['run', id], id !== undefined, () => fetchRun(id as string))
export const usePayrollRegister = (id: string | undefined) => useScoped(['register', id], id !== undefined, () => fetchRegister(id as string))
export const usePayrollCost = (id: string | undefined) => useScoped(['cost', id], id !== undefined, () => fetchCost(id as string))
export const useRunPayslip = (runId: string | undefined, staffId: string | undefined) =>
  useScoped(['slip', runId, staffId], runId !== undefined && staffId !== undefined, () => fetchPayslip(runId as string, staffId as string))
export const useMyPayslip = (id: string | undefined) => useScoped(['mine', id], id !== undefined, () => fetchMyPayslip(id as string))
export const usePayrollSettings = (enabled: boolean) => useScoped(['settings'], enabled, fetchSettings)
export const usePayrollStructures = (enabled: boolean) => useScoped(['structures'], enabled, fetchStructures)
export const usePayrollRates = (enabled: boolean) => useScoped(['rates'], enabled, fetchRates)
export const usePayrollSettlements = (enabled: boolean) => useScoped(['settlements'], enabled, fetchSettlements)

export function useSettingsPreview(body: PreviewBody | null) {
  return useScoped(['settings-preview', body], body !== null, () => previewSettings(body as PreviewBody), 5_000)
}

export function useSettlementPreview(body: SettlementBody | null) {
  return useScoped(['settlement-preview', body], body !== null, () => previewSettlement(body as SettlementBody), 5_000)
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function usePayrollWrites() {
  const queryClient = useQueryClient()
  const { guard } = useStepUp()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: PAYROLL_KEY })
      }
    })
  return {
    createRun: (month: string) => attempt(() => createRun(month)),
    deleteRun: (id: string) => attempt(() => deleteRun(id)),
    adjust: (runId: string, body: AdjustmentBody) => attempt(() => addAdjustment(runId, body)),
    unadjust: (runId: string, id: string) => attempt(() => removeAdjustment(runId, id)),
    approve: (id: string) => attempt(() => guard('Approving a pay run freezes every figure in it.', () => approveRun(id))),
    publish: (id: string) => attempt(() => publishRun(id)),
    bank: (id: string) => attempt(() => guard('The bank file carries account numbers.', () => bankFile(id))),
    ecr: (id: string) => attempt(() => guard('The provident fund file carries UAN numbers.', () => ecrFile(id))),
    esi: (id: string) => attempt(() => guard('The ESI file carries insurance numbers.', () => esiFile(id))),
    form138: (year: number, quarter: number) => attempt(() => guard('The tax return carries PAN numbers.', () => form138(year, quarter))),
    registerCsv: (id: string) => attempt(() => fetchRegisterCsv(id)),
    settings: (body: SettingsBody) => attempt(() => changeSettings(body)),
    structure: (body: StructureBody) => attempt(() => setStructure(body)),
    confirmRate: (id: string) => attempt(() => confirmRate(id)),
    settle: (body: SettlementBody) => attempt(() => createSettlement(body)),
    discard: (id: string) => attempt(() => discardSettlement(id)),
    approveSettlement: (id: string) => attempt(() => guard('Approving a settlement commits money to a person.', () => approveSettlement(id))),
    paySettlement: (id: string, paidOn: string) => attempt(() => paySettlement(id, paidOn)),
  }
}

export function useRunDetails(ids: readonly string[]) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated'
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: [...PAYROLL_KEY, 'run', id, account?.account_id, account?.tenant_id],
      queryFn: () => fetchRun(id),
      enabled: on,
      retry: false,
      staleTime: 15_000,
    })),
  })
}

export async function loadPayslip(runId: string, staffId: string): Promise<{ error: string | null; value?: Awaited<ReturnType<typeof fetchPayslip>> }> {
  try {
    return { error: null, value: await fetchPayslip(runId, staffId) }
  } catch (e) {
    return { error: reason(e) }
  }
}

export async function loadMyPayslip(id: string): Promise<{ error: string | null; value?: Awaited<ReturnType<typeof fetchMyPayslip>> }> {
  try {
    return { error: null, value: await fetchMyPayslip(id) }
  } catch (e) {
    return { error: reason(e) }
  }
}
