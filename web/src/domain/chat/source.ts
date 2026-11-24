import type { Saved } from '@/domain/auth/permissions'
import type { Conversation, Message, Presence, WhoAdds } from './chat'
import { useSeedChat } from './chatSeed'
import { useServerChat } from './chatServer'

interface MessagePage {
  messages: readonly Message[]
  more: boolean
  state?: 'loading' | 'failed'
}

export interface ChatOrder {
  id: string
  client: string
  address: string
  status: string
  holder: string | null
  due: Date
  sent: Date | null
  works: boolean
}

export interface OrderThread {
  id: string | null
  count: number
  member: boolean
  order: ChatOrder
}

export const ORDER_START = 'order:'

export interface ChatSource {
  me: string
  announce: boolean
  groups: boolean
  lead: string | null
  ready: boolean
  now(): Date
  watch(id: string, pages: number): () => void
  conversations(): readonly Conversation[]
  messages(id: string, page: number): MessagePage
  send(id: string, body: string, clientId: string, replyTo?: string): Promise<string | null>
  edit(id: string, messageId: string, body: string): Promise<string | null>
  remove(id: string, messageId: string): Promise<string | null>
  react(id: string, messageId: string, emoji: string): Promise<string | null>
  markRead(id: string, seq: number): Promise<string | null>
  mute(id: string, until: Date | null): Promise<string | null>
  pin(id: string, on: boolean): Promise<string | null>
  hide(id: string, on: boolean): Promise<string | null>
  createGroup(title: string, members: readonly string[], whoAdds: WhoAdds): Promise<Saved>
  addMembers(id: string, members: readonly string[]): Promise<string | null>
  removeMember(id: string, who: string): Promise<string | null>
  leave(id: string): Promise<string | null>
  rename(id: string, title: string): Promise<string | null>
  openDirect(accountId: string): Promise<Saved>
  name(id: string): string
  people(): readonly string[]
  orders(q: string): readonly string[]
  order(id: string): ChatOrder | null
  presence(id: string): Presence | null
  saveToNotes(id: string, messageId: string, orderId: string): Promise<string | null>
  orderThread?(orderId: string): OrderThread | null
}

export function useChatSource(): ChatSource {
  const seed = useSeedChat()
  return useServerChat() ?? seed
}
