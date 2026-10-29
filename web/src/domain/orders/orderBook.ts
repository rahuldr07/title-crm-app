import type { Order } from '@/data/types'
import { createStore, useStore } from '@/shared/lib/store'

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
  orders: Order[] | null
  extra: Order[]
  unread: boolean
  loading: boolean
  truncated: boolean
  caps: OrderCaps
}

const EMPTY: Book = { server: false, orders: null, extra: [], unread: false, loading: false, truncated: false, caps: NO_ORDER_CAPS }

const store = createStore<Book>(EMPTY)

export const useOrderBook = (): Book => useStore(store)

export const currentOrderBook = (): Book => store.get()

export function setServerOrders(book: Omit<Book, 'server' | 'extra'>): void {
  store.set({ server: true, ...book, extra: store.get().extra })
}

export function holdServerOrder(order: Order): void {
  store.update((prev) => (prev.server ? { ...prev, extra: [order, ...prev.extra.filter((o) => o.id !== order.id)] } : prev))
}

export const findServerOrder = (book: Pick<Book, 'orders' | 'extra'>, number: string): Order | undefined =>
  book.orders?.find((o) => o.id === number) ?? book.extra.find((o) => o.id === number)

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
  `${doing} needs the “${capability}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`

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
