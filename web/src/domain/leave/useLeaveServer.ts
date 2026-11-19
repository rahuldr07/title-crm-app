import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import {
  addAdjustment,
  addRequest,
  addType,
  cancelRequest,
  changePolicy,
  changeType,
  claimCompOff,
  decideCompOff,
  decideRequest,
  fetchBalances,
  fetchCalendar,
  fetchCompOffs,
  fetchCoverRules,
  fetchEligible,
  fetchLeaveDays,
  fetchPatterns,
  fetchPolicy,
  fetchRequests,
  fetchTypes,
  installDefaults,
  previewRequest,
  retireType,
  setAllowance,
  setCoverRule,
  type CoverModeCode,
  type RequestBody,
  type TypeBody,
  type WireLeavePolicy,
} from './leave.api'
import { leaveServerLeave, setServerLeave, type LeaveCaps, type LeaveSlice } from './leaveBook'

const LEAVE_KEY = ['leave']

const queue = createWriteQueue()

export const useLeaveWritesPending = queue.usePending

const capsOf = (held: readonly string[]): LeaveCaps => ({
  request: held.includes('leave.request'),
  view: held.includes('leave.view'),
  approve: held.includes('leave.approve'),
  manage: held.includes('leave.manage'),
})

type Read<T> = { ok: true; value: T } | { ok: false; noRecord: boolean }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    (e: unknown) => ({ ok: false as const, noRecord: e instanceof AppError && e.code === 'leave.no_staff_record' }),
  )

const skipped = <T,>(): Promise<Read<T> | null> => Promise.resolve(null)

export function useLeaveServer(): void {
  const { account, authState } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const on = account !== null && authState === 'authenticated' && caps.request

  const q = useQuery({
    queryKey: [...LEAVE_KEY, 'book', account?.account_id, account?.tenant_id, on, caps.view],
    queryFn: async () => {
      const [types, policy, balances, requests, compOffs, eligible, coverRules, patterns] = await Promise.all([
        read(fetchTypes()),
        read(fetchPolicy()),
        read(fetchBalances()),
        read(fetchRequests()),
        read(fetchCompOffs()),
        read(fetchEligible()),
        caps.view ? read(fetchCoverRules()) : skipped<Awaited<ReturnType<typeof fetchCoverRules>>>(),
        caps.view ? read(fetchPatterns()) : skipped<Awaited<ReturnType<typeof fetchPatterns>>>(),
      ])
      const unread: LeaveSlice[] = []
      const own = (name: LeaveSlice, r: Read<unknown> | null) => {
        if (r && !r.ok && !r.noRecord) unread.push(name)
      }
      own('types', types)
      own('policy', policy)
      own('balances', balances)
      own('requests', requests)
      own('compOffs', compOffs)
      own('coverRules', coverRules)
      own('patterns', patterns)
      const noRecord = [balances, requests, compOffs, eligible].some((r) => !r.ok && r.noRecord)
      return {
        noRecord,
        types: types.ok ? types.value : [],
        policy: policy.ok ? policy.value : null,
        balances: balances.ok ? balances.value : null,
        requests: requests.ok ? requests.value : [],
        compOffs: compOffs.ok ? compOffs.value : [],
        eligible: eligible.ok ? eligible.value : [],
        coverRules: coverRules?.ok ? coverRules.value : [],
        patterns: patterns?.ok ? patterns.value : [],
        unread,
      }
    },
    enabled: on,
    retry: false,
    staleTime: 20_000,
  })

  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerLeave({ ...data, caps })
    else if (on && error)
      setServerLeave({ noRecord: false, types: [], policy: null, balances: null, requests: [], compOffs: [], eligible: [], coverRules: [], patterns: [], caps, unread: ['types', 'policy', 'balances', 'requests', 'compOffs', 'coverRules', 'patterns'] })
    else if (!on || isPending) leaveServerLeave()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, caps.request, caps.view, caps.approve, caps.manage])
}

export function useLeaveCalendar(first: string, last: string, enabled: boolean) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && enabled
  return useQuery({
    queryKey: [...LEAVE_KEY, 'calendar', account?.account_id, account?.tenant_id, first, last],
    queryFn: () => fetchCalendar(first, last),
    enabled: on,
    retry: false,
    staleTime: 15_000,
  })
}

export function useLeaveDays(first: string, last: string, enabled: boolean, who: string) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && enabled
  return useQuery({
    queryKey: [...LEAVE_KEY, 'days', account?.account_id, account?.tenant_id, first, last, who],
    queryFn: () => fetchLeaveDays(first, last, who),
    enabled: on,
    retry: false,
    staleTime: 15_000,
  })
}

export function useBalancesOf(who: string, enabled: boolean) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && enabled
  return useQuery({
    queryKey: [...LEAVE_KEY, 'balances-of', account?.account_id, account?.tenant_id, who],
    queryFn: () => fetchBalances(who),
    enabled: on,
    retry: false,
    staleTime: 15_000,
  })
}

export function useLeavePreview(body: RequestBody | null) {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && body !== null
  return useQuery({
    queryKey: [...LEAVE_KEY, 'preview', account?.account_id, account?.tenant_id, body],
    queryFn: () => previewRequest(body as RequestBody),
    enabled: on,
    retry: false,
    staleTime: 5_000,
  })
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function useLeaveWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: LEAVE_KEY })
      }
    })
  return {
    file: (body: RequestBody & { reason: string }) => attempt(() => addRequest(body)),
    decide: (id: string, decision: 'approved' | 'declined', note?: string) => attempt(() => decideRequest(id, decision, note)),
    cancel: (id: string) => attempt(() => cancelRequest(id)),
    claim: (day: string, why?: string) => attempt(() => claimCompOff(day, why)),
    decideComp: (id: string, decision: 'approved' | 'declined', note?: string) => attempt(() => decideCompOff(id, decision, note)),
    policy: (body: WireLeavePolicy) => attempt(() => changePolicy(body)),
    cover: (body: { department_id: string; minimum_cover?: number; cover_mode?: CoverModeCode }) => attempt(() => setCoverRule(body)),
    addType: (body: TypeBody & { code: string; name: string; is_comp_off?: boolean }) => attempt(() => addType(body)),
    changeType: (id: string, body: TypeBody) => attempt(() => changeType(id, body)),
    retireType: (id: string) => attempt(() => retireType(id)),
    defaults: () => attempt(() => installDefaults()),
    allowance: (who: string, days: string | null) => attempt(() => setAllowance(who, days)),
    adjust: (body: { staff_member_id: string; leave_type_id: string; effective_on: string; days: string; reason: string }) => attempt(() => addAdjustment(body)),
  }
}
