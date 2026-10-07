import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { companyStore } from '@/domain/company/companyStore'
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
import { currentBook, leaveServerBook, setServerBook, type BookCaps } from './clientBook'

const KEY = ['book']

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
      caps.viewClients ? fetchClients() : [],
      caps.viewClients ? fetchProducts() : [],
      caps.viewWorkflow ? fetchPromiseRules() : [],
      caps.viewWorkflow ? fetchStatuses() : null,
      priced ? fetchRateCards() : [],
    ])
    return { clients, products, rules, statuses, rates }
  }

  const book = useQuery({
    queryKey: [...KEY, caps.viewClients, caps.viewWorkflow, priced],
    queryFn: load,
    enabled: on,
    retry: false,
    staleTime: 30_000,
  })

  const { data, error } = book
  useEffect(() => {
    if (on && data) {
      setServerBook({
        clients: caps.viewClients ? data.clients.map(clientFrom) : null,
        sla: caps.viewClients && caps.viewWorkflow ? rulesFrom(data.rules, data.clients, data.products) : null,
        statuses: data.statuses ? statusRowsFrom(data.statuses, companyStore.get().statuses) : null,
        statusDetail: data.statuses ? statusDetailFrom(data.statuses) : {},
        products: data.products,
        rates: data.rates,
        caps,
      })
    } else if (!on || error) {
      leaveServerBook()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, caps.viewClients, caps.manageClients, caps.viewRates, caps.manageRates, caps.viewWorkflow, caps.manageWorkflow])
}

const idOfClient = (name: string): string | undefined => companyStore.get().clients.find((c) => c.n === name)?.id

const idOfProduct = (code: string): string | null | undefined =>
  code === 'Any' ? null : currentBook().products.find((p) => p.code === code)?.id

export function useBookWrites() {
  const queryClient = useQueryClient()
  const refetch = () => queryClient.invalidateQueries({ queryKey: KEY })

  const attempt = async (work: () => Promise<void>): Promise<string | null> => {
    try {
      await work()
      return null
    } catch (e) {
      return reason(e)
    } finally {
      await refetch()
    }
  }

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
    saveStatus: (id: string, body: { name: string; pauses_clock: boolean; needs_reason: boolean }) =>
      attempt(async () => void (await changeStatus(id, body))),
  }
}
