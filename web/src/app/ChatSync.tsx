import { useEffect, useRef } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { badge, firstLine, isMuted, type Conversation, type Message } from '@/domain/chat/chat'
import { setChatBadge } from '@/domain/chat/chatBadge'
import { openChat, useChatPanel } from '@/domain/chat/chatPanel'
import { useChatSource } from '@/domain/chat/source'
import { now } from '@/shared/lib/clock'
import { listOf } from '@/shared/lib/format'
import type { Toast } from '@/shared/ui/toasts'

const FOLD_MS = 10_000

interface Hit {
  conv: Conversation
  m: Message
}

const mayToast = (): boolean => document.visibilityState === 'visible'

const clip = (s: string): string => (s.length > 90 ? `${s.slice(0, 89)}…` : s)

export default function ChatSync({ toast }: { toast: Toast }) {
  const source = useChatSource()
  const go = useNavigate()
  const phone = window.matchMedia('(max-width: 820px)').matches
  const { open } = useChatPanel()
  const onChat = useRouterState({ select: (s) => /^\/chat(\/|$)/.test(s.location.pathname) })
  const quiet = onChat || (open && !phone)
  const convs = source.conversations()
  const seen = useRef<{ who: string; seqs: Map<string, number> } | null>(null)
  const held = useRef<Hit[]>([])
  const timer = useRef<number | null>(null)
  const hush = useRef(quiet)

  useEffect(() => {
    hush.current = quiet
    if (quiet) held.current = []
  }, [quiet])

  useEffect(() => {
    const at = now()
    const me = source.me
    setChatBadge(badge(convs, me, at))
    const was = seen.current?.who === me ? seen.current.seqs : null
    seen.current = { who: me, seqs: new Map(convs.map((c) => [c.id, c.lastSeq])) }
    if (!was || hush.current) return
    const hits = convs.flatMap((conv) => {
      const from = was.get(conv.id) ?? 0
      if (conv.lastSeq <= from || isMuted(conv, at)) return []
      return source
        .messages(conv.id, 0)
        .messages.filter((m) => m.seq > from && m.authorId !== me && !m.removedAt && (conv.kind === 'direct' || m.mentions.includes(me) || m.mentions.includes('here')))
        .map((m) => ({ conv, m }))
    })
    if (!hits.length) return
    const reveal = (id: string | null) => (phone ? void go(id ? { to: '/chat/$id', params: { id } } : { to: '/chat' }) : openChat(id))
    const show = (batch: Hit[]) => {
      const last = batch.at(-1)
      if (!last || hush.current || !mayToast()) return
      const one = new Set(batch.map((h) => h.conv.id)).size === 1
      const action = { label: 'Open', on: () => reveal(one ? last.conv.id : null) }
      if (batch.length === 1)
        return toast({ tone: 'info', title: last.conv.kind === 'direct' ? 'New message' : `Mentioned in ${last.conv.title}`, rec: source.name(last.m.authorId), text: clip(firstLine(last.m.body)), action })
      toast({ tone: 'info', title: `${batch.length} new messages`, text: clip(listOf([...new Set(batch.map((h) => source.name(h.m.authorId)))])), action })
    }
    if (timer.current !== null) {
      held.current.push(...hits)
      return
    }
    show(hits)
    const fold = () => {
      const next = held.current
      held.current = []
      timer.current = next.length ? window.setTimeout(fold, FOLD_MS) : null
      show(next)
    }
    timer.current = window.setTimeout(fold, FOLD_MS)
  }, [convs, source, toast, go, phone])

  useEffect(
    () => () => {
      window.clearTimeout(timer.current ?? undefined)
      setChatBadge({ direct: 0, mentions: 0 })
    },
    [],
  )
  return null
}
