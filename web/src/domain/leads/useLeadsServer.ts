import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import {
  addActivity,
  addContact,
  changeContact,
  changeLead,
  createLead,
  fetchFollowUps,
  fetchLead,
  fetchLeadSettings,
  fetchLeads,
  importLeads,
  loseLead,
  removeContact,
  winLead,
  type ActivityKind,
  type ContactBody,
  type LeadBody,
} from './leads.api'
import { leaveServerLeads, setServerLeads, type LeadCaps, type LeadSlice } from './leadBook'

const KEY = ['leads']

const queue = createWriteQueue()

export const useLeadWritesPending = queue.usePending

const capsOf = (held: readonly string[]): LeadCaps => ({
  view: held.includes('leads.view'),
  manage: held.includes('leads.manage'),
  clients: held.includes('clients.manage'),
  priced: held.includes('pricing'),
})

type Read<T> = { ok: true; value: T } | { ok: false }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const }),
  )

export function useLeadsServer(): void {
  const { account, authState } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const on = account !== null && authState === 'authenticated' && caps.view

  const q = useQuery({
    queryKey: [...KEY, 'book', account?.account_id, account?.tenant_id, on],
    queryFn: async () => {
      const [leads, followUps, settings] = await Promise.all([read(fetchLeads()), read(fetchFollowUps()), read(fetchLeadSettings())])
      const unread: LeadSlice[] = []
      if (!leads.ok) unread.push('leads')
      if (!followUps.ok) unread.push('followUps')
      if (!settings.ok) unread.push('settings')
      return { leads: leads.ok ? leads.value : [], followUps: followUps.ok ? followUps.value.count : null, settings: settings.ok ? settings.value : null, unread }
    },
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })

  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerLeads({ ...data, caps })
    else if (on && error) setServerLeads({ leads: [], followUps: null, settings: null, caps, unread: ['leads', 'followUps', 'settings'] })
    else if (!on || isPending) leaveServerLeads()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, caps.view, caps.manage, caps.clients, caps.priced])
}

export function useLeadDetail(id: string | undefined) {
  const { account } = useSession()
  return useQuery({
    queryKey: [...KEY, 'one', account?.account_id, account?.tenant_id, id],
    queryFn: () => fetchLead(id ?? ''),
    enabled: !!id,
    retry: false,
    staleTime: 15_000,
  })
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function useLeadWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: KEY })
        await queryClient.invalidateQueries({ queryKey: ['book'] })
      }
    })
  return {
    create: (body: Parameters<typeof createLead>[0]) => attempt(() => createLead(body)),
    change: (id: string, body: LeadBody) => attempt(() => changeLead(id, body)),
    note: (id: string, kind: ActivityKind, summary: string) => attempt(() => addActivity(id, { kind, summary })),
    addContact: (id: string, body: ContactBody) => attempt(() => addContact(id, body)),
    changeContact: (id: string, contact: string, body: ContactBody) => attempt(() => changeContact(id, contact, body)),
    removeContact: (id: string, contact: string) => attempt(() => removeContact(id, contact)),
    win: (id: string, body: { client_code: string; client_name?: string; timezone?: string }) => attempt(() => winLead(id, body)),
    lose: (id: string, why: string) => attempt(() => loseLead(id, why)),
    importCsv: (csv: string, dryRun: boolean) => attempt(() => importLeads(csv, dryRun)),
  }
}
