import { PRODUCTS } from '@/data/catalog'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { money, r2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { CLIENT_CAPABILITY } from '@/domain/company/clients'
import { refusal, type Actor } from '@/domain/auth/permissions'

interface Price {
  cl: string
  pr: string
  amt: number | null
  from: Date
}

const store = persistedStore<Price[]>('clientPrices', [])

export const useClientPrices = (): Price[] => useStore(store)

export const currentPrices = (): Price[] => store.get()

export const standardPrice = (pr: string): number => PRODUCTS.find((p) => p.id === pr)?.fee ?? 0

export const priceFor = (cl: string, pr: string, prices: readonly Price[] = store.get(), at?: Date): number =>
  prices.findLast((p) => p.cl === cl && p.pr === pr && !(at && p.from > at))?.amt ?? standardPrice(pr)

const priceRefusal = (actor: Actor) => refusal(actor, CLIENT_CAPABILITY, 'Changing a client’s prices')

export function setClientPrice(actor: Actor, cl: string, pr: string, amount: number | null): string | null {
  const refused = priceRefusal(actor)
  if (refused) return refused
  if (!PRODUCTS.some((p) => p.id === pr)) return 'Choose a product from the catalogue.'
  if (amount !== null && !(amount > 0)) return 'A price has to be above zero. Clear it to go back to the standard price.'
  if (amount !== null && amount > 10_000) return `${money(amount)} is more than any order is priced at. Check the figure.`
  const amt = amount === null || r2(amount) === standardPrice(pr) ? null : r2(amount)
  store.update((all) => [...all, { cl, pr, amt, from: now() }])
  return null
}
