import { useNow } from '@/ui/now'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { demo } from './demo'
import { API_URL, server } from './server'
import type { Source } from './source'
import type { AssignInput, CostInput, DraftChange, DraftStatus, AttendanceDecision, Approval, ChatMessage, EntryInput, ChatPage, Mute, Reaction, InvoiceStatus, LeaveDecision, MoveInput, NotificationPage, Order, OrdersQuery, PunchInput, Range, ReportKind, Stage } from './types'

export const source: Source = API_URL ? server : demo

const keep = <T,>(prev: T | undefined) => prev

export const useOrders = (q: OrdersQuery) => useQuery({ placeholderData: keep, queryKey: ['orders', q], queryFn: () => source.orders(q) })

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

export function usePause() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ order, stage }: { order: Order; stage: Stage }) => source.pause(order, stage),
    onSettled: (_d, _e, v) => refresh(v.order.id),
  })
}

export function useRemoveNote() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ order, noteId }: { order: Order; noteId: string }) => source.removeNote(order, noteId),
    onSettled: (_d, _e, v) => refresh(v.order.id),
  })
}

export function useAddCost() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ order, cost }: { order: Order; cost: CostInput }) => source.addCost(order, cost),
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

export const usePunches = (range: Range, staffId?: string, enabled = true) => useQuery({ placeholderData: keep, queryKey: ['punches', range.first, range.last, staffId ?? 'all'], queryFn: () => source.punches(range, staffId), enabled })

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

export const useInvoices = (status?: InvoiceStatus, clientId?: string) => useQuery({ placeholderData: keep, queryKey: ['invoices', status ?? 'all', clientId ?? 'all'], queryFn: () => source.invoices(status, clientId) })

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

export const useReport = (kind: ReportKind, range: Range) => useQuery({ placeholderData: keep, queryKey: ['report', kind, range.first, range.last], queryFn: () => source.report(kind, range) })

export const useNotifications = () => useQuery({ queryKey: ['notifications'], queryFn: () => source.notifications(), refetchInterval: 120_000 })

export function useReadNotification() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id?: string) => source.readNotification(id),
    onMutate: async (id?: string) => {
      await qc.cancelQueries({ queryKey: ['notifications'] })
      const at = new Date().toISOString()
      qc.setQueryData<NotificationPage>(['notifications'], (page) => {
        if (!page) return page
        const items = page.items.map((n) => (!id || n.id === id ? { ...n, read_at: n.read_at ?? at } : n))
        return { ...page, items, unread_count: items.filter((n) => !n.read_at).length }
      })
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

export const useConversations = () => useQuery({ queryKey: ['conversations'], queryFn: () => source.conversations(), refetchInterval: 15_000 })

export const useConversation = (id: string) => useQuery({ queryKey: ['conversation', id], queryFn: () => source.conversation(id), refetchInterval: 15_000 })

export const useMessages = (id: string) => useQuery({ queryKey: ['messages', id], queryFn: () => source.messages(id), refetchInterval: 5_000 })

export const useChatPeople = (enabled = true) => useQuery({ queryKey: ['chat-people'], queryFn: () => source.chatPeople(), staleTime: 10 * 60_000, enabled })

export const usePresence = (ids: string[]) => {
  const key = [...new Set(ids)].sort()
  return useQuery({ queryKey: ['presence', key], queryFn: () => source.presence(key), enabled: key.length > 0, staleTime: 60_000, refetchInterval: 60_000 })
}

export const useChatUnread = (enabled = true) => useQuery({ queryKey: ['chat-unread'], queryFn: () => source.chatUnread(), refetchInterval: 20_000, enabled })

export const useSeen = (id: string, seq: number | null) => useQuery({ queryKey: ['seen', id, seq], queryFn: () => source.seen(id, seq ?? 0), enabled: seq !== null, refetchInterval: 10_000 })

export const useMembers = (id: string, enabled = true) => useQuery({ queryKey: ['members', id], queryFn: () => source.members(id), enabled })

export const useOrderThread = (orderId: string, enabled = true) => useQuery({ queryKey: ['order-thread', orderId], queryFn: () => source.orderThread(orderId), enabled })

function useChatRefresh() {
  const qc = useQueryClient()
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: ['conversations'] })
    void qc.invalidateQueries({ queryKey: ['chat-unread'] })
    if (id) {
      void qc.invalidateQueries({ queryKey: ['messages', id] })
      void qc.invalidateQueries({ queryKey: ['conversation', id] })
      void qc.invalidateQueries({ queryKey: ['seen', id] })
    }
  }
}

function usePatchMessage(id: string) {
  const qc = useQueryClient()
  return (m: ChatMessage) => qc.setQueryData<ChatPage>(['messages', id], (p) => (p ? { ...p, messages: p.messages.map((x) => (x.id === m.id || x.client_id === m.client_id ? m : x)) } : p))
}

export function useSend(id: string) {
  const qc = useQueryClient()
  const refresh = useChatRefresh()
  const patch = usePatchMessage(id)
  return useMutation({
    mutationFn: ({ body, clientId, replyToSeq }: { body: string; clientId: string; replyToSeq: number | null; author: string }) => source.send(id, body, clientId, replyToSeq),
    onMutate: ({ body, clientId, replyToSeq, author }) => {
      qc.setQueryData<ChatPage>(['messages', id], (p) => {
        if (!p) return p
        const seq = (p.messages[p.messages.length - 1]?.seq ?? 0) + 0.5
        const temp: ChatMessage = { id: `pending-${clientId}`, seq, conversation_id: id, author_id: author, body, mentions: [], orders: [], reply_to_seq: replyToSeq, client_id: clientId, edited_at: null, removed_at: null, created_at: new Date().toISOString(), reactions: {} }
        return { ...p, messages: [...p.messages, temp] }
      })
    },
    onSuccess: patch,
    onSettled: () => refresh(id),
  })
}

export function useEditMessage(id: string) {
  const refresh = useChatRefresh()
  const patch = usePatchMessage(id)
  return useMutation({ mutationFn: ({ messageId, body }: { messageId: string; body: string }) => source.editMessage(messageId, body), onSuccess: patch, onSettled: () => refresh(id) })
}

export function useRemoveMessage(id: string) {
  const refresh = useChatRefresh()
  const patch = usePatchMessage(id)
  return useMutation({ mutationFn: (messageId: string) => source.removeMessage(messageId), onSuccess: patch, onSettled: () => refresh(id) })
}

export function useReact(id: string) {
  const qc = useQueryClient()
  const patch = usePatchMessage(id)
  return useMutation({
    mutationFn: ({ messageId, emoji, on }: { messageId: string; emoji: Reaction; on: boolean; me: string }) => source.react(messageId, emoji, on),
    onMutate: ({ messageId, emoji, on, me }) => {
      qc.setQueryData<ChatPage>(['messages', id], (p) =>
        p
          ? {
              ...p,
              messages: p.messages.map((m) => {
                if (m.id !== messageId) return m
                const by = (m.reactions[emoji] ?? []).filter((a) => a !== me)
                return { ...m, reactions: { ...m.reactions, [emoji]: on ? [...by, me] : by } }
              }),
            }
          : p,
      )
    },
    onSuccess: patch,
  })
}

export function useSaveToNote() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: ({ messageId, orderId }: { messageId: string; orderId: string }) => source.saveToNote(messageId, orderId), onSuccess: (_d, v) => void qc.invalidateQueries({ queryKey: ['order', v.orderId] }) })
}

export function useReadTo(id: string) {
  const refresh = useChatRefresh()
  return useMutation({ mutationFn: (seq: number) => source.readTo(id, seq), onSettled: () => refresh() })
}

export function useOpenDirect() {
  const refresh = useChatRefresh()
  return useMutation({ mutationFn: (accountId: string) => source.openDirect(accountId), onSettled: () => refresh() })
}

export function useNewGroup() {
  const refresh = useChatRefresh()
  return useMutation({ mutationFn: ({ title, memberIds }: { title: string; memberIds: string[] }) => source.newGroup(title, memberIds), onSettled: () => refresh() })
}

export function useOpenOrderThread() {
  const qc = useQueryClient()
  const refresh = useChatRefresh()
  return useMutation({
    mutationFn: (orderId: string) => source.openOrderThread(orderId),
    onSettled: (_d, _e, orderId) => {
      refresh()
      void qc.invalidateQueries({ queryKey: ['order-thread', orderId] })
    },
  })
}

export type ChatSetting = { kind: 'mute'; duration: Mute } | { kind: 'pin'; on: boolean } | { kind: 'hide'; on: boolean } | { kind: 'leave' }

export function useChatSetting(id: string) {
  const refresh = useChatRefresh()
  return useMutation({
    mutationFn: (s: ChatSetting) => (s.kind === 'mute' ? source.mute(id, s.duration) : s.kind === 'pin' ? source.pin(id, s.on) : s.kind === 'hide' ? source.hide(id, s.on) : source.leave(id)),
    onSettled: () => refresh(id),
  })
}

export const useSearch = (q: string) => {
  const text = q.trim()
  return useQuery({ queryKey: ['search', text], queryFn: () => source.search(text), enabled: text.length >= 2, staleTime: 60_000, placeholderData: (prev) => prev })
}

export const useRecordPetty = (boxId: string) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: EntryInput) => source.recordPetty(boxId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['petty-ledger', boxId] })
      void qc.invalidateQueries({ queryKey: ['petty-boxes'] })
    },
  })
}

export const useDesk = (departmentId?: string) => useQuery({ queryKey: ['desk', departmentId ?? null], queryFn: () => source.desk(departmentId), refetchInterval: 60_000 })
export const useLoadToday = (enabled = true) => useQuery({ queryKey: ['load-today'], queryFn: () => source.loadToday(), enabled, refetchInterval: 120_000 })
export const useWaiting = (enabled = true) => useQuery({ queryKey: ['waiting'], queryFn: () => source.waiting(), enabled, refetchInterval: 60_000 })
export const useGiveOutPreview = (ids: string[], enabled = true) => useQuery({ queryKey: ['give-out-preview', ...ids], queryFn: () => source.giveOutPreview(ids), enabled: enabled && ids.length > 0, staleTime: 0, gcTime: 0 })
export const useGiven = (day?: string) => useQuery({ placeholderData: keep, queryKey: ['given', day ?? null], queryFn: () => source.given(day), refetchInterval: 120_000 })
export function useGiveOut() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (ids: string[]) => source.giveOut(ids),
    onSuccess: () => {
      for (const key of ['waiting', 'given', 'exceptions', 'capacity', 'desk', 'load-today', 'orders', 'order', 'dashboard']) void qc.invalidateQueries({ queryKey: [key] })
    },
  })
}
export const useExceptions = (enabled = true) => useQuery({ queryKey: ['exceptions'], queryFn: () => source.exceptions(), enabled, refetchInterval: 120_000 })

const useTeamRefresh = () => {
  const qc = useQueryClient()
  return () => {
    for (const key of ['exceptions', 'capacity', 'desk', 'load-today', 'waiting', 'given', 'orders', 'order', 'dashboard']) void qc.invalidateQueries({ queryKey: [key] })
  }
}

export const useAssign = () => {
  const refresh = useTeamRefresh()
  return useMutation({
    mutationFn: (v: { orderId: string; stage: Stage; input: AssignInput }) => source.assign(v.orderId, v.stage, v.input),
    onSuccess: refresh,
  })
}

export const useReplaceToday = () => {
  const refresh = useTeamRefresh()
  return useMutation({ mutationFn: () => source.replaceToday(), onSuccess: refresh })
}

export const useIntakeAddress = () => useQuery({ queryKey: ['intake-address'], queryFn: () => source.intakeAddress(), staleTime: 10 * 60_000 })

export const useIntakeNames = () => useQuery({ queryKey: ['intake-names'], queryFn: () => source.intakeNames(), staleTime: 10 * 60_000 })

export const useDrafts = (status: DraftStatus | 'waiting') => useQuery({ placeholderData: keep, queryKey: ['drafts', status], queryFn: () => source.drafts(status), refetchInterval: 60_000 })

export const useDraftCount = (enabled = true) => useQuery({ queryKey: ['drafts', 'count'], queryFn: () => source.draftCount(), enabled, refetchInterval: 60_000 })

export const useDraft = (id: string) => useQuery({ queryKey: ['draft', id], queryFn: () => source.draft(id), refetchInterval: (q) => (q.state.data?.reading === 'reading' ? 5_000 : false) })

const useDraftRefresh = (id: string) => {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['draft', id] })
    void qc.invalidateQueries({ queryKey: ['drafts'] })
  }
}

export const useChangeDraft = (id: string) => {
  const refresh = useDraftRefresh(id)
  return useMutation({ mutationFn: (c: DraftChange) => source.changeDraft(id, c), onSuccess: refresh })
}

export const useCreateFromDraft = (id: string) => {
  const refresh = useDraftRefresh(id)
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (confirmDuplicate: boolean) => source.createFromDraft(id, confirmDuplicate),
    onSuccess: () => {
      refresh()
      void qc.invalidateQueries({ queryKey: ['orders'] })
    },
  })
}

export const useApplyDraft = (id: string) => {
  const refresh = useDraftRefresh(id)
  return useMutation({ mutationFn: (v: { status: string; version: number }) => source.applyDraft(id, v.status, v.version), onSuccess: refresh })
}

export const useDismissDraft = (id: string) => {
  const refresh = useDraftRefresh(id)
  return useMutation({ mutationFn: (reason: string) => source.dismissDraft(id, reason), onSuccess: refresh })
}

export const useReopenDraft = (id: string) => {
  const refresh = useDraftRefresh(id)
  return useMutation({ mutationFn: () => source.reopenDraft(id), onSuccess: refresh })
}

export const useOrderFiles = (orderId: string) => useQuery({ queryKey: ['order-files', orderId], queryFn: () => source.orderFiles(orderId), enabled: !!orderId })
export const useFileData = (fileId: string) => useQuery({ queryKey: ['file-data', fileId], queryFn: () => source.fileData(fileId), enabled: !!fileId, staleTime: 10 * 60_000, gcTime: 15 * 60_000 })

export const FACTORS_KEY = ['second-factors']
