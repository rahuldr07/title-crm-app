import { PRODUCTS } from '@/data/catalog'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { money, r2 } from '@/shared/lib/format'
import { CLIENT_CAPABILITY } from '@/domain/company/clients'
import { refusal, type Actor } from '@/domain/auth/permissions'

type Prices = Record<string, Record<string, number>>

const store = persistedStore<Prices>('clientPrices', {})

export const useClientPrices = (): Prices => useStore(store)

export const standardPrice = (pr: string): number => PRODUCTS.find((p) => p.id === pr)?.fee ?? 0

export const priceFor = (cl: string, pr: string, prices: Prices = store.get()): number => prices[cl]?.[pr] ?? standardPrice(pr)

const priceRefusal = (actor: Actor) => refusal(actor, CLIENT_CAPABILITY, 'Changing a client’s prices')

export function setClientPrice(actor: Actor, cl: string, pr: string, amount: number | null): string | null {
  const refused = priceRefusal(actor)
  if (refused) return refused
  if (!PRODUCTS.some((p) => p.id === pr)) return 'Choose a product from the catalogue.'
  if (amount !== null && !(amount > 0)) return 'A price has to be above zero. Clear it to go back to the standard price.'
  if (amount !== null && amount > 10_000) return `${money(amount)} is more than any order is priced at. Check the figure.`
  store.update((all) => {
    const rest = Object.fromEntries(Object.entries(all[cl] ?? {}).filter(([k]) => k !== pr))
    return { ...all, [cl]: amount === null || r2(amount) === standardPrice(pr) ? rest : { ...rest, [pr]: r2(amount) } }
  })
  return null
}
