import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import {
  addCreditNote,
  createDraft,
  fetchInvoice,
  fetchInvoices,
  fetchInvoicesCsv,
  fetchMatrix,
  fetchUnbilled,
  issueInvoice,
  recordPayment,
  voidDraft,
  type InvoiceQuery,
  type PaymentMethod,
  type WireInvoice,
  type WireMatrix,
  type WireUnbilled,
} from './invoices.api'
import { leaveServerInvoices, setServerInvoices, type InvoiceCaps, type InvoiceSlice } from './invoiceBook'

const KEY = ['invoices']

const queue = createWriteQueue()

export const useInvoiceWritesPending = queue.usePending

const capsOf = (held: readonly string[]): InvoiceCaps => ({
  view: held.includes('invoices.view'),
  manage: held.includes('invoices.manage'),
  record: held.includes('payments.record'),
  priced: held.includes('pricing'),
})

interface Loaded {
  invoices: WireInvoice[] | null
  unbilled: WireUnbilled[] | null
  matrix: WireMatrix | null
  unread: InvoiceSlice[]
}

type Read<T> = { ok: true; value: T } | { ok: false }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const }),
  )

export function useInvoicesServer(): void {
  const { account, authState } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const on = account !== null && authState === 'authenticated' && caps.view && caps.priced

  const load = async (): Promise<Loaded> => {
    const [invoices, unbilled, matrix] = await Promise.all([read(fetchInvoices()), read(fetchUnbilled()), read(fetchMatrix())])
    const unread: InvoiceSlice[] = []
    if (!invoices.ok) unread.push('invoices')
    if (!unbilled.ok) unread.push('unbilled')
    if (!matrix.ok) unread.push('matrix')
    return { invoices: invoices.ok ? invoices.value : null, unbilled: unbilled.ok ? unbilled.value : null, matrix: matrix.ok ? matrix.value : null, unread }
  }

  const q = useQuery({
    queryKey: [...KEY, 'all', account?.account_id, account?.tenant_id, on],
    queryFn: load,
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })

  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerInvoices({ caps, unread: data.unread })
    else if (on && error) setServerInvoices({ caps, unread: ['invoices', 'unbilled', 'matrix'] })
    else if (!on || isPending) leaveServerInvoices()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, caps.view, caps.manage, caps.record, caps.priced])
}

export function useInvoiceData(): { data: Loaded | undefined; loading: boolean } {
  const { account } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const q = useQuery<Loaded>({ queryKey: [...KEY, 'all', account?.account_id, account?.tenant_id, caps.view && caps.priced], enabled: false })
  return { data: q.data, loading: q.isPending }
}

export function useInvoiceDetail(id: string | null) {
  const { account } = useSession()
  return useQuery({
    queryKey: [...KEY, 'one', account?.account_id, account?.tenant_id, id],
    queryFn: () => fetchInvoice(id ?? ''),
    enabled: !!id,
    retry: false,
    staleTime: 15_000,
  })
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function useInvoiceWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: KEY })
      }
    })
  return {
    draft: (body: { client_id: string; month?: string; order_id?: string }) => attempt(() => createDraft(body)),
    issue: (id: string, on?: string) => attempt(() => issueInvoice(id, on)),
    void: (id: string, note: string) => attempt(() => voidDraft(id, note)),
    pay: (id: string, body: { amount: string; received_on?: string; method: PaymentMethod; reference?: string }) => attempt(() => recordPayment(id, body)),
    credit: (id: string, body: { amount?: string; reason_note: string; issued_on?: string }) => attempt(() => addCreditNote(id, body)),
    csv: (q: InvoiceQuery) => attempt(() => fetchInvoicesCsv(q)),
  }
}
