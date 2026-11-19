import { useEffect } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { changeLoanSettings, fetchLoanDetail, fetchLoanLimit, fetchLoans, fetchLoanSettings, moveLoan, previewLoan, requestLoan, type LoanMove, type LoanTerms, type WireLoanSettings } from './loans.api'
import { leaveServerLoans, setServerLoans, type LoanCaps, type LoanSlice } from './loansBook'

const LOANS_KEY = ['loans']

const queue = createWriteQueue()

export const useLoanWritesPending = queue.usePending

const capsOf = (held: readonly string[]): LoanCaps => ({
  request: held.includes('loans.request'),
  view: held.includes('loans.view'),
  approve: held.includes('loans.approve'),
  manage: held.includes('loans.manage'),
})

type Read<T> = { ok: true; value: T } | { ok: false; noRecord: boolean }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    (e: unknown) => ({ ok: false as const, noRecord: e instanceof AppError && e.code === 'loans.no_staff_record' }),
  )

export function useLoansServer(): void {
  const { account, authState } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const on = account !== null && authState === 'authenticated' && caps.request

  const q = useQuery({
    queryKey: [...LOANS_KEY, 'book', account?.account_id, account?.tenant_id, on],
    queryFn: async () => {
      const [loans, settings] = await Promise.all([read(fetchLoans()), read(fetchLoanSettings())])
      const unread: LoanSlice[] = []
      if (!loans.ok && !loans.noRecord) unread.push('loans')
      if (!settings.ok) unread.push('settings')
      return {
        noRecord: !loans.ok && loans.noRecord,
        loans: loans.ok ? loans.value : [],
        settings: settings.ok ? settings.value : null,
        unread,
      }
    },
    enabled: on,
    retry: false,
    staleTime: 20_000,
  })

  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerLoans({ ...data, caps })
    else if (on && error) setServerLoans({ noRecord: false, loans: [], settings: null, caps, unread: ['loans', 'settings'] })
    else if (!on || isPending) leaveServerLoans()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, caps.request, caps.view, caps.approve, caps.manage])
}

export function useLoanDetail(id: string | undefined, enabled: boolean) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && enabled && !!id
  return useQuery({
    queryKey: [...LOANS_KEY, 'detail', account?.account_id, account?.tenant_id, id],
    queryFn: () => fetchLoanDetail(id as string),
    enabled: on,
    retry: false,
    staleTime: 10_000,
  })
}

export function useLoanDetails(ids: readonly string[]) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated'
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: [...LOANS_KEY, 'detail', account?.account_id, account?.tenant_id, id],
      queryFn: () => fetchLoanDetail(id),
      enabled: on,
      retry: false,
      staleTime: 10_000,
    })),
  })
}

export function useAdvanceLimit(enabled: boolean) {
  const { account, authState } = useSession()
  return useQuery({
    queryKey: [...LOANS_KEY, 'limit', account?.account_id, account?.tenant_id, 'advance'],
    queryFn: () => fetchLoanLimit('advance'),
    enabled: account !== null && authState === 'authenticated' && enabled,
    retry: false,
    staleTime: 20_000,
  })
}

export function useLoanPreview(body: LoanTerms | null) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && body !== null
  return useQuery({
    queryKey: [...LOANS_KEY, 'preview', account?.account_id, account?.tenant_id, body],
    queryFn: () => previewLoan(body as LoanTerms),
    enabled: on,
    retry: false,
    staleTime: 5_000,
  })
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function useLoanWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: LOANS_KEY })
        await queryClient.invalidateQueries({ queryKey: ['payroll'] })
      }
    })
  return {
    request: (body: LoanTerms & { note: string }) => attempt(() => requestLoan(body)),
    move: (id: string, move: LoanMove, note?: string) => attempt(() => moveLoan(id, move, note)),
    settings: (body: Omit<WireLoanSettings, 'saved'>) => attempt(() => changeLoanSettings(body)),
  }
}
