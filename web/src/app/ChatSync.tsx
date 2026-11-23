import { useEffect } from 'react'
import { badge } from '@/domain/chat/chat'
import { setChatBadge } from '@/domain/chat/chatBadge'
import { useChatSource } from '@/domain/chat/source'
import { now } from '@/shared/lib/clock'

export default function ChatSync() {
  const { conversations, me } = useChatSource()
  const convs = conversations()
  useEffect(() => setChatBadge(badge(convs, me, now())), [convs, me])
  useEffect(() => () => setChatBadge({ direct: 0, mentions: 0 }), [])
  return null
}
