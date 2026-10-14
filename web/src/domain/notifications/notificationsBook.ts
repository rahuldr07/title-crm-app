import { createStore, useStore } from '@/shared/lib/store'

interface Book {
  server: boolean
  unread: number
  failed: boolean
}

const OFF: Book = { server: false, unread: 0, failed: false }

const store = createStore<Book>(OFF)

export const useNotificationBook = (): Book => useStore(store)

export const setServerNotifications = (next: Omit<Book, 'server'>): void => store.set({ server: true, ...next })

export function leaveServerNotifications(): void {
  if (store.get().server) store.reset()
}
