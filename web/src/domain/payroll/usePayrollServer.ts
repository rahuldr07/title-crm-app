import { useEffect } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError, refusalOf } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import {
  fetchCost,
  fetchMine,
  fetchMyPayslip,
  fetchPayslip,
  fetchRates,
  fetchRegister,
  fetchRun,
  fetchRuns,
  fetchSettings,
  fetchSettlements,
  fetchStructures,
  previewSettings,
  previewSettlement,
  type PreviewBody,
  type SettlementBody,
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

export const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export const PAYROLL_KEY_OF = PAYROLL_KEY

export const payrollQueue = queue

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

export async function loadPayslip(runId: string, staffId: string): Promise<{ error: string | null; refused?: string | null; value?: Awaited<ReturnType<typeof fetchPayslip>> }> {
  try {
    return { error: null, value: await fetchPayslip(runId, staffId) }
  } catch (e) {
    return { error: reason(e), refused: refusalOf(e) }
  }
}

export async function loadMyPayslip(id: string): Promise<{ error: string | null; refused?: string | null; value?: Awaited<ReturnType<typeof fetchMyPayslip>> }> {
  try {
    return { error: null, value: await fetchMyPayslip(id) }
  } catch (e) {
    return { error: reason(e), refused: refusalOf(e) }
  }
}
