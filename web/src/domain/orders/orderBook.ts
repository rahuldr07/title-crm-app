import type { Order } from '@/data/types'
import { createStore, useStore } from '@/shared/lib/store'
import { deniedByServer } from '@/domain/auth/capWords'

export interface OrderCaps {
  view: boolean
  create: boolean
  move: boolean
  moveOwn: boolean
  cancel: boolean
  reopen: boolean
}

const NO_ORDER_CAPS: OrderCaps = { view: false, create: false, move: false, moveOwn: false, cancel: false, reopen: false }

interface Book {
  server: boolean
  held: Order[]
  unread: boolean
  loading: boolean
  caps: OrderCaps
}

const EMPTY: Book = { server: false, held: [], unread: false, loading: false, caps: NO_ORDER_CAPS }

const HELD_MOST = 1000

const store = createStore<Book>(EMPTY)

export const useOrderBook = (): Book => useStore(store)

export const currentOrderBook = (): Book => store.get()

export function setServerOrders(book: Omit<Book, 'server' | 'held'>): void {
  store.set({ server: true, held: store.get().held, ...book })
}

export function holdServerOrders(orders: readonly Order[]): void {
  const ids = new Set(orders.map((o) => o.id))
  store.update((prev) => (prev.server ? { ...prev, held: [...orders, ...prev.held.filter((o) => !ids.has(o.id))].slice(0, HELD_MOST) } : prev))
}

export const findServerOrder = (book: Pick<Book, 'held'>, number: string): Order | undefined => book.held.find((o) => o.id === number)

export function whenOrderHeld(number: string, timeoutMs: number): Promise<boolean> {
  if (findServerOrder(store.get(), number)) return Promise.resolve(true)
  return new Promise<boolean>((resolve) => {
    const stop = (held: boolean) => {
      clearTimeout(timer)
      off()
      resolve(held)
    }
    const off = store.subscribe(() => {
      if (findServerOrder(store.get(), number)) stop(true)
    })
    const timer = setTimeout(() => stop(false), timeoutMs)
  })
}

export function leaveServerOrders(): void {
  if (store.get().server) store.reset()
}

const DENIED = (doing: string, capability: string) =>
  deniedByServer(doing, capability)

const KEYS: Record<keyof OrderCaps, string> = {
  view: 'orders.view',
  create: 'orders.create',
  move: 'orders.move',
  moveOwn: 'orders.move.own',
  cancel: 'orders.cancel',
  reopen: 'orders.reopen',
}

export function orderRefusal(capability: keyof OrderCaps, doing: string): string | null {
  const { caps, unread, server } = store.get()
  if (!caps[capability]) return DENIED(doing, KEYS[capability])
  if (server && unread) return `${doing} is off. The orders could not be read from the server, so changes here are off. Reload to try again.`
  return null
}
