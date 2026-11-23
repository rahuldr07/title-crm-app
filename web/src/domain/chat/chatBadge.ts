import { createStore, useStore } from '@/shared/lib/store'

interface ChatBadge {
  direct: number
  mentions: number
}

const store = createStore<ChatBadge>({ direct: 0, mentions: 0 })

export const useChatBadge = (): ChatBadge => useStore(store)

export function setChatBadge(next: ChatBadge): void {
  const was = store.get()
  if (was.direct !== next.direct || was.mentions !== next.mentions) store.set(next)
}
