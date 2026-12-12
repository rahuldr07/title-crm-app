import { useNow } from '@/ui/now'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { demo } from './demo'
import { API_URL, server } from './server'
import type { Source } from './source'
import type { AttendanceDecision, Approval, InvoiceStatus, LeaveDecision, MoveInput, Order, OrdersQuery, PunchInput, Range, ReportKind, Stage } from './types'

export const source: Source = API_URL ? server : demo

export const useOrders = (q: OrdersQuery) => useQuery({ queryKey: ['orders', q], queryFn: () => source.orders(q) })

export const useOrder = (id: string) => useQuery({ queryKey: ['order', id], queryFn: () => source.order(id) })

export const useToday = () => useQuery({ queryKey: ['today'], queryFn: () => source.today(), refetchInterval: 60_000 })

export const useBalances = () => useQuery({ queryKey: ['balances'], queryFn: () => source.balances() })

export const usePayslips = () => useQuery({ queryKey: ['payslips'], queryFn: () => source.payslips() })

export const useDashboard = () => useQuery({ queryKey: ['dashboard'], queryFn: () => source.dashboard() })

function useRefresh() {
  const qc = useQueryClient()
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: ['orders'] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
    if (id) void qc.invalidateQueries({ queryKey: ['order', id] })
  }
}

export function useMove() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ order, input }: { order: Order; input: MoveInput }) => source.move(order, input),
    onSettled: (_d, _e, v) => refresh(v.order.id),
  })
}

export function useStart() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ order, stage }: { order: Order; stage: Stage }) => source.start(order, stage),
    onSettled: (_d, _e, v) => refresh(v.order.id),
  })
}

export function useAddNote() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ order, body }: { order: Order; body: string }) => source.addNote(order, body),
    onSettled: (_d, _e, v) => refresh(v.order.id),
  })
}

export function usePunch() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: PunchInput) => source.punch(p),
    onSettled: () => void qc.invalidateQueries({ queryKey: ['today'] }),
  })
}

const pad = (n: number) => String(n).padStart(2, '0')

export const dateKey = (t: number | Date) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const lastDays = (n: number): Range => ({ first: dateKey(Date.now() - (n - 1) * 86_400_000), last: dateKey(Date.now()) })

export const todayRange = (): Range => lastDays(1)

export const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => source.roles(), staleTime: 30 * 60_000 })

export const useStaff = () => useQuery({ queryKey: ['staff'], queryFn: () => source.staff(), staleTime: 5 * 60_000 })

export const useDepartments = () => useQuery({ queryKey: ['departments'], queryFn: () => source.departments(), staleTime: 30 * 60_000 })

export const useStaffMember = (id: string) => useQuery({ queryKey: ['staff', id], queryFn: () => source.staffMember(id) })

export const useStaffHistory = (id: string, enabled = true) => useQuery({ queryKey: ['staff-history', id], queryFn: () => source.staffHistory(id), enabled })

export const useDays = (range: Range, staffId?: string, enabled = true) =>
  useQuery({ queryKey: ['days', range.first, range.last, staffId ?? 'all'], queryFn: () => source.days(range, staffId), enabled, refetchInterval: 120_000 })

export const usePunches = (range: Range, staffId?: string, enabled = true) => useQuery({ queryKey: ['punches', range.first, range.last, staffId ?? 'all'], queryFn: () => source.punches(range, staffId), enabled })

export const useSignIns = (accountId?: string, enabled = true) => useQuery({ queryKey: ['sign-ins', accountId ?? 'all'], queryFn: () => source.signIns(accountId), enabled })

export const useQuality = (range: Range, personId?: string, enabled = true) =>
  useQuery({ queryKey: ['quality', range.first, range.last, personId ?? 'all'], queryFn: () => source.quality(range, personId), enabled })

export const useTimeWorked = (range: Range, personId?: string, enabled = true) =>
  useQuery({ queryKey: ['time-worked', range.first, range.last, personId ?? 'all'], queryFn: () => source.timeWorked(range, personId), enabled })

export const useCapacity = (enabled = true) => useQuery({ queryKey: ['capacity'], queryFn: () => source.capacity(), enabled, refetchInterval: 120_000 })

export function useApprovals(can: { leave: boolean; attendance: boolean }) {
  const leave = useQuery({ queryKey: ['approvals', 'leave'], queryFn: () => source.leaveRequests(true), enabled: can.leave })
  const corrections = useQuery({ queryKey: ['approvals', 'corrections'], queryFn: () => source.corrections(true), enabled: can.attendance })
  const overtime = useQuery({ queryKey: ['approvals', 'overtime'], queryFn: () => source.overtime(true), enabled: can.attendance })
  const items: Approval[] = [
    ...(leave.data ?? []).map((item) => ({ kind: 'leave' as const, item })),
    ...(corrections.data ?? []).map((item) => ({ kind: 'correction' as const, item })),
    ...(overtime.data ?? []).map((item) => ({ kind: 'overtime' as const, item })),
  ].sort((a, b) => a.item.created_at.localeCompare(b.item.created_at))
  const all = [can.leave ? leave : null, can.attendance ? corrections : null, can.attendance ? overtime : null].filter((q) => q !== null)
  return {
    items,
    pending: all.some((q) => q.isPending),
    error: all.find((q) => q.error)?.error ?? null,
    refreshing: all.some((q) => q.isRefetching),
    refetch: () => all.forEach((q) => void q.refetch()),
  }
}

export function useDecide() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ approval, yes, note }: { approval: Approval; yes: boolean; note: string | null }) => {
      if (approval.kind === 'leave') return source.decideLeave(approval.item.id, (yes ? 'approved' : 'declined') as LeaveDecision, note)
      const d = (yes ? 'approved' : 'refused') as AttendanceDecision
      return approval.kind === 'correction' ? source.decideCorrection(approval.item.id, d, note) : source.decideOvertime(approval.item.id, d, note)
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['approvals'] })
      void qc.invalidateQueries({ queryKey: ['days'] })
    },
  })
}

export const useLeaveAll = (enabled = true) => useQuery({ queryKey: ['approvals', 'leave-all'], queryFn: () => source.leaveRequests(false), enabled })

export function useOnLeaveToday(enabled = true) {
  const q = useLeaveAll(enabled)
  const today = dateKey(useNow())
  return new Set((q.data ?? []).filter((l) => l.status === 'approved' && l.starts_on <= today && l.ends_on >= today).map((l) => l.staff_member_id))
}

export const useCounties = () => useQuery({ queryKey: ['counties'], queryFn: () => source.counties(), staleTime: 10 * 60_000 })

export const useClients = () => useQuery({ queryKey: ['clients'], queryFn: () => source.clients(), staleTime: 10 * 60_000 })

export const useGlance = (clientId?: string) => useQuery({ queryKey: ['glance', clientId ?? 'all'], queryFn: () => source.glance(clientId) })

export const useAgeing = () => useQuery({ queryKey: ['ageing'], queryFn: () => source.ageing() })

export const useInvoices = (status?: InvoiceStatus, clientId?: string) => useQuery({ queryKey: ['invoices', status ?? 'all', clientId ?? 'all'], queryFn: () => source.invoices(status, clientId) })

export const usePayrollRuns = () => useQuery({ queryKey: ['payroll-runs'], queryFn: () => source.payrollRuns() })

export const usePayrollCost = (runId: string | undefined) => useQuery({ queryKey: ['payroll-cost', runId], queryFn: () => source.payrollCost(runId!), enabled: !!runId })

export const useOpenings = () => useQuery({ queryKey: ['openings'], queryFn: () => source.openings() })

export const useCandidates = () => useQuery({ queryKey: ['candidates'], queryFn: () => source.candidates() })

export function useMoveCandidate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reject }: { id: string; reject?: string }) => (reject ? source.rejectCandidate(id, reject) : source.advanceCandidate(id)),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['candidates'] })
      void qc.invalidateQueries({ queryKey: ['openings'] })
    },
  })
}

export const usePettyBoxes = () => useQuery({ queryKey: ['petty-boxes'], queryFn: () => source.pettyBoxes() })

export const usePettyLedger = (boxId: string) => useQuery({ queryKey: ['petty-ledger', boxId], queryFn: () => source.pettyLedger(boxId) })

export const useReport = (kind: ReportKind, range: Range) => useQuery({ queryKey: ['report', kind, range.first, range.last], queryFn: () => source.report(kind, range) })

export const useNotifications = () => useQuery({ queryKey: ['notifications'], queryFn: () => source.notifications(), refetchInterval: 120_000 })

export function useReadNotification() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id?: string) => source.readNotification(id),
    onSettled: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}
