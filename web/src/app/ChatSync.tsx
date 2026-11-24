import { useEffect, useRef } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { badge, firstLine, isMuted, type Conversation } from '@/domain/chat/chat'
import { setChatBadge } from '@/domain/chat/chatBadge'
import { openChat, useChatPanel } from '@/domain/chat/chatPanel'
import { useChatSource } from '@/domain/chat/source'
import { useChatLive } from '@/domain/chat/chatStream'
import { listOf } from '@/shared/lib/format'
import type { Toast } from '@/shared/ui/toasts'

const FOLD_MS = 10_000

interface Hit {
  conv: Conversation
  by: string | null
  line: string
}

const mayToast = (): boolean => document.visibilityState === 'visible' && document.hasFocus()

const clip = (s: string): string => (s.length > 90 ? `${s.slice(0, 89)}…` : s)

export default function ChatSync({ toast }: { toast: Toast }) {
  useChatLive()
  const source = useChatSource()
  const go = useNavigate()
  const phone = window.matchMedia('(max-width: 820px)').matches
  const { open } = useChatPanel()
  const onChat = useRouterState({ select: (s) => /^\/chat(\/|$)/.test(s.location.pathname) })
  const quiet = onChat || (open && !phone)
  const convs = source.conversations()
  const seen = useRef<{ who: string; seqs: Map<string, { seq: number; mentions: number }> } | null>(null)
  const held = useRef<Hit[]>([])
  const timer = useRef<number | null>(null)
  const hush = useRef(quiet)

  useEffect(() => {
    hush.current = quiet
    if (quiet) held.current = []
  }, [quiet])

  useEffect(() => {
    if (!source.ready) return
    const at = source.now()
    const me = source.me
    setChatBadge(badge(convs, me, at))
    const was = seen.current?.who === me ? seen.current.seqs : null
    seen.current = { who: me, seqs: new Map(convs.map((c) => [c.id, { seq: c.lastSeq, mentions: c.mentions }])) }
    if (!was || hush.current) return
    const hits = convs.flatMap((c): Hit[] => {
      const from = was.get(c.id) ?? { seq: 0, mentions: 0 }
      if (c.lastSeq <= from.seq || isMuted(c, at) || !c.last || c.last.authorId === me || c.last.removed) return []
      if (c.kind === 'direct') return [{ conv: c, by: c.last.authorId, line: c.last.line }]
      if (c.mentions <= from.mentions) return []
      const m = source
        .messages(c.id, 0)
        .messages.findLast((x) => x.seq > from.seq && x.authorId !== me && !x.removedAt && (x.mentions.includes(me) || x.mentions.includes('here')))
      return [m ? { conv: c, by: m.authorId, line: firstLine(m.body) } : { conv: c, by: null, line: 'Open the conversation to read it.' }]
    })
    if (!hits.length) return
    const reveal = (id: string | null) => (phone ? void go(id ? { to: '/chat/$id', params: { id } } : { to: '/chat' }) : openChat(id))
    const show = (batch: Hit[]) => {
      const last = batch.at(-1)
      if (!last || hush.current || !mayToast()) return
      const one = new Set(batch.map((h) => h.conv.id)).size === 1
      const action = { label: 'Open', on: () => reveal(one ? last.conv.id : null) }
      if (batch.length === 1)
        return toast({ tone: 'info', title: last.conv.kind === 'direct' ? 'New message' : `Mentioned in ${last.conv.title}`, ...(last.by ? { rec: source.name(last.by) } : {}), text: clip(last.line), action })
      toast({ tone: 'info', title: `${batch.length} new messages`, text: clip(listOf([...new Set(batch.flatMap((h) => (h.by ? [source.name(h.by)] : [])))])), action })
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
