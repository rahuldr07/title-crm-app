import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { companyStore } from '@/domain/company/companyStore'
import { WORKFLOW_KEY } from '@/domain/company/useWorkflowServer'
import {
  addClient,
  addProduct,
  addPromiseRule,
  addRateCard,
  changeClient,
  changeProduct,
  changePromiseRule,
  changeRateCard,
  changeStatus,
  fetchClients,
  fetchProducts,
  fetchPromiseRules,
  fetchRateCards,
  fetchStatuses,
  removePromiseRule,
  removeRateCard,
  setClientActive,
  setProductActive,
} from './clients.api'
import { clientFrom, rulesFrom, statusDetailFrom, statusRowsFrom } from './clients.map'
import { currentBook, leaveServerBook, setServerBook, type BookCaps, type BookSlice } from './clientBook'

const KEY = ['book']

const queue = createWriteQueue()

export const useBookWritesPending = queue.usePending

type Read<T> = { ok: true; value: T } | { ok: false }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const }),
  )

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

const capsOf = (held: readonly string[]): BookCaps => ({
  viewClients: held.includes('clients.view'),
  manageClients: held.includes('clients.manage'),
  viewRates: held.includes('rates.view'),
  manageRates: held.includes('rates.manage'),
  viewWorkflow: held.includes('settings.workflow.view'),
  manageWorkflow: held.includes('settings.workflow.manage'),
})

export function useBookServer(): void {
  const { account, authState, can } = useSession()
  const on = account !== null && authState === 'authenticated'
  const caps = capsOf(account?.capabilities ?? [])
  const priced = can('pricing') && caps.viewRates

  const load = async () => {
    const [clients, products, rules, statuses, rates] = await Promise.all([
      caps.viewClients ? read(fetchClients()) : null,
      caps.viewClients ? read(fetchProducts()) : null,
      caps.viewWorkflow ? read(fetchPromiseRules()) : null,
      caps.viewWorkflow ? read(fetchStatuses()) : null,
      priced ? read(fetchRateCards()) : null,
    ])
    const unread: BookSlice[] = []
    if (clients && !clients.ok) unread.push('clients')
    if (products && !products.ok) unread.push('products')
    if (rules && !rules.ok) unread.push('rules')
    if (statuses && !statuses.ok) unread.push('statuses')
    if (rates && !rates.ok) unread.push('rates')
    return {
      clients: clients?.ok ? clients.value : null,
      products: products?.ok ? products.value : null,
      rules: rules?.ok ? rules.value : null,
      statuses: statuses?.ok ? statuses.value : null,
      rates: rates?.ok ? rates.value : [],
      unread,
    }
  }

  const book = useQuery({
    queryKey: [...KEY, account?.account_id, account?.tenant_id, caps.viewClients, caps.viewWorkflow, priced],
    queryFn: load,
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })

  const { data, error, isPending } = book
  useEffect(() => {
    if (on && data) {
      const ruleSource = data.clients && data.products && data.rules
      setServerBook({
        clients: data.clients ? data.clients.map(clientFrom) : null,
        sla: ruleSource ? rulesFrom(data.rules ?? [], data.clients ?? [], data.products ?? []) : null,
        statuses: data.statuses ? statusRowsFrom(data.statuses, companyStore.get().statuses) : null,
        statusDetail: data.statuses ? statusDetailFrom(data.statuses) : {},
        products: data.products ?? [],
        rates: priced ? data.rates : [],
        caps,
        unread: data.unread,
      })
    } else if (!on || error || isPending) {
      leaveServerBook()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, priced, caps.viewClients, caps.manageClients, caps.viewRates, caps.manageRates, caps.viewWorkflow, caps.manageWorkflow])
}

const idOfClient = (name: string): string | undefined => companyStore.get().clients.find((c) => c.n === name)?.id

const idOfProduct = (code: string): string | null | undefined =>
  code === 'Any' ? null : currentBook().products.find((p) => p.code === code)?.id

export function useBookWrites() {
  const queryClient = useQueryClient()
  const refetch = () => queryClient.invalidateQueries({ queryKey: KEY })

  const attempt = (work: () => Promise<void>): Promise<string | null> =>
    queue.run(async () => {
      try {
        await work()
        return null
      } catch (e) {
        return reason(e)
      } finally {
        await refetch()
      }
    })

  return {
    addClient: (code: string, name: string, perOrder: boolean, active: boolean) =>
      attempt(async () => {
        const made = await addClient({ code, name, invoices_every_order: perOrder })
        if (!active) await setClientActive(made.id, false)
      }),
    saveClient: (id: string, perOrder: boolean, active: boolean, wasActive: boolean) =>
      attempt(async () => {
        await changeClient(id, { invoices_every_order: perOrder })
        if (active !== wasActive) await setClientActive(id, active)
      }),
    addProduct: (code: string, name: string) => attempt(async () => void (await addProduct({ code, name }))),
    renameProduct: (id: string, name: string) => attempt(async () => void (await changeProduct(id, { name }))),
    setProductActive: (id: string, active: boolean) => attempt(async () => void (await setProductActive(id, active))),
    addRule: (client: string, product: string, hours: number) =>
      attempt(async () => {
        const productId = idOfProduct(product)
        const clientId = idOfClient(client)
        if (productId === undefined || !clientId) throw new AppError('server', 'That client or product is not on the server yet.')
        await addPromiseRule({ client_id: clientId, product_id: productId, promise_hours: hours })
      }),
    setRuleHours: (id: string, hours: number) => attempt(async () => void (await changePromiseRule(id, { promise_hours: hours }))),
    removeRule: (id: string) => attempt(async () => void (await removePromiseRule(id))),
    addRate: (body: Parameters<typeof addRateCard>[0]) => attempt(async () => void (await addRateCard(body))),
    changeRate: (id: string, body: Parameters<typeof changeRateCard>[1]) =>
      attempt(async () => void (await changeRateCard(id, body))),
    removeRate: (id: string) => attempt(async () => void (await removeRateCard(id))),
    saveStatus: (id: string, body: { name?: string; pauses_clock?: boolean; needs_reason?: boolean }) =>
      attempt(async () => {
        await changeStatus(id, body)
        await queryClient.invalidateQueries({ queryKey: WORKFLOW_KEY })
      }),
  }
}
