import { useEffect } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { createStore, useStore } from '@/shared/lib/store'

interface Panel {
  open: boolean
  conversationId: string | null
}

const CLOSED: Panel = { open: false, conversationId: null }

export const CHAT_PANEL_ID = 'chat-panel'

const PREFIX = 'titlecrm.chat.panel.'

const store = createStore<Panel & { who: string | null }>({ ...CLOSED, who: null })

function load(who: string): Panel {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(PREFIX + who) ?? 'null')
    if (typeof raw !== 'object' || raw === null) return CLOSED
    const { open, conversationId } = raw as Record<string, unknown>
    return { open: open === true, conversationId: typeof conversationId === 'string' ? conversationId : null }
  } catch {
    return CLOSED
  }
}

function put(next: Panel): void {
  const { who } = store.get()
  store.set({ ...next, who })
  if (!who) return
  try {
    window.localStorage.setItem(PREFIX + who, JSON.stringify(next))
  } catch {
    return
  }
}

export function useChatPanel(): Panel {
  const { me } = useSession()
  const state = useStore(store)
  useEffect(() => {
    if (store.get().who !== me.id) store.set({ ...load(me.id), who: me.id })
  }, [me.id])
  return state.who === me.id ? { open: state.open, conversationId: state.conversationId } : CLOSED
}

export const openChat = (id?: string | null): void => put({ open: true, conversationId: id === undefined ? store.get().conversationId : id })

export const closeChat = (): void => put({ open: false, conversationId: store.get().conversationId })

export const toggleChat = (): void => (store.get().open ? closeChat() : openChat())
