import { router, useRouter } from 'expo-router'
import { Pressable, View, type TextStyle } from 'react-native'
import type { ChatMessage, Conversation, OrderCard, Presence, PresenceState } from '@/data/types'
import { radius, space, statusLabel, toneOfStatus, type, useTheme, type Palette } from '@/theme'
import { due } from '@/ui/format'
import { useNow } from '@/ui/now'
import { Avatar, Icon, type IconName, Pill, Text, Txt } from '@/ui/kit'

export const REACTIONS = ['👍', '✅', '👀', '🙏'] as const

export const EDIT_MINUTES = 15

export const KIND_ICON: Record<Conversation['kind'], IconName> = {
  direct: 'person-outline',
  room: 'people-outline',
  group: 'people-circle-outline',
  announce: 'megaphone-outline',
  order: 'document-text-outline',
}

export function presenceTone(state: PresenceState | undefined, c: Palette): string | undefined {
  if (state === 'in') return c.success
  if (state === 'working') return c.accent
  if (state === 'break') return c.warning
  return undefined
}

export const PRESENCE_WORD: Record<PresenceState, string> = { in: 'In', working: 'Working', break: 'On a break', leave: 'On leave', off: 'Away' }

export function ConvAvatar({ conv, presence, size = 44 }: { conv: Conversation; presence?: Presence; size?: 40 | 44 }) {
  const { c } = useTheme()
  if (conv.kind === 'direct') return <Avatar name={conv.title} size={size} presence={presenceTone(presence?.state, c)} />
  const tone = conv.kind === 'announce' ? c.accent : conv.kind === 'order' ? c.infoText : c.textSecondary
  const bg = conv.kind === 'announce' ? c.accentSoft : conv.kind === 'order' ? c.infoSoft : c.surfaceMuted
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={KIND_ICON[conv.kind]} size={size * 0.46} color={tone} />
    </View>
  )
}

export const openConversation = (id: string) => router.push({ pathname: '/conversation/[id]', params: { id } })

export const clientId = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

export const firstLine = (body: string) => (body.split('\n')[0] ?? '').replace(/\*\*/g, '')

const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

export function dayLabel(iso: string, now: number): string {
  const d = new Date(iso)
  const gap = Math.round((startOf(new Date(now)) - startOf(d)) / 86_400_000)
  if (gap === 0) return 'Today'
  if (gap === 1) return 'Yesterday'
  if (gap < 7) return d.toLocaleDateString([], { weekday: 'long' })
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
}

export function listTime(iso: string | null, now: number): string {
  if (!iso) return ''
  const d = new Date(iso)
  const gap = Math.round((startOf(new Date(now)) - startOf(d)) / 86_400_000)
  if (gap === 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (gap === 1) return 'Yesterday'
  if (gap < 7) return d.toLocaleDateString([], { weekday: 'short' })
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

export type Row =
  | { k: 'day'; key: string; label: string }
  | { k: 'new'; key: string }
  | { k: 'msg'; key: string; m: ChatMessage; first: boolean; last: boolean }

const GROUP_MS = 5 * 60_000

export function rowsOf(messages: readonly ChatMessage[], now: number, unreadAfter: number | null, me: string): Row[] {
  const out: Row[] = []
  let prevDay = ''
  let newShown = false
  messages.forEach((m, i) => {
    const label = dayLabel(m.created_at, now)
    if (label !== prevDay) {
      out.push({ k: 'day', key: `d-${m.id}`, label })
      prevDay = label
    }
    if (!newShown && unreadAfter !== null && m.seq > unreadAfter && m.author_id !== me) {
      out.push({ k: 'new', key: 'new' })
      newShown = true
    }
    const prev = messages[i - 1]
    const next = messages[i + 1]
    const joins = (a: ChatMessage | undefined, b: ChatMessage | undefined) =>
      !!a && !!b && a.author_id === b.author_id && !a.removed_at && !b.removed_at && !b.reply_to_seq && dayLabel(a.created_at, now) === dayLabel(b.created_at, now) && Date.parse(b.created_at) - Date.parse(a.created_at) <= GROUP_MS
    const first = !joins(prev, m) || (newShown && out[out.length - 1]?.k === 'new')
    const last = !joins(m, next)
    out.push({ k: 'msg', key: m.client_id || m.id, m, first, last })
  })
  return out
}

type Token = { k: 'text' | 'bold' | 'mention' | 'order' | 'link'; t: string }

export function tokensOf(body: string, names: readonly string[]): Token[][] {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const people = [...names].sort((a, b) => b.length - a.length).map(esc)
  const mention = people.length ? `@(?:here|${people.join('|')})` : '@here'
  const re = new RegExp(`(\\*\\*[^*\\n]+\\*\\*)|(https?:\\/\\/[^\\s]+)|(${mention})|(#[A-Za-z]{2,4}-\\d{4}-\\d{3,5})`, 'g')
  return body.split('\n').map((line) => {
    const out: Token[] = []
    let at = 0
    for (const hit of line.matchAll(re)) {
      const i = hit.index ?? 0
      if (i > at) out.push({ k: 'text', t: line.slice(at, i) })
      const [all, bold, link, who] = hit
      if (bold) out.push({ k: 'bold', t: bold.slice(2, -2) })
      else if (link) out.push({ k: 'link', t: link })
      else if (who) out.push({ k: 'mention', t: who })
      else out.push({ k: 'order', t: all })
      at = i + all.length
    }
    if (at < line.length) out.push({ k: 'text', t: line.slice(at) })
    return out
  })
}

export function Body({ body, names, me, orders, color }: { body: string; names: readonly string[]; me: string; orders: OrderCard[]; color: string }) {
  const { c } = useTheme()
  const router = useRouter()
  const lines = tokensOf(body, names)
  return (
    <Txt style={[type.body as TextStyle, { color, fontSize: 16, lineHeight: 22 }]}>
      {lines.map((line, li) => (
        <Txt key={li}>
          {li ? '\n' : ''}
          {line.map((t, i) => {
            if (t.k === 'bold') return <Txt key={i} style={{ fontWeight: '600' }}>{t.t}</Txt>
            if (t.k === 'mention') {
              const self = t.t === `@${me}` || t.t === '@here'
              return (
                <Txt key={i} style={{ fontWeight: '600', color: self ? c.warningText : c.accent, backgroundColor: self ? c.warningSoft : 'transparent' }}>
                  {t.t}
                </Txt>
              )
            }
            if (t.k === 'order') {
              const hit = orders.find((o) => `#${o.number}`.toUpperCase() === t.t.toUpperCase())
              if (!hit) return <Txt key={i}>{t.t}</Txt>
              return (
                <Txt key={i} accessibilityRole="link" onPress={() => router.push(`/orders/${hit.id}`)} style={{ fontWeight: '600', color: c.infoText, textDecorationLine: 'underline' }}>
                  {t.t}
                </Txt>
              )
            }
            if (t.k === 'link') return <Txt key={i} style={{ color: c.infoText, textDecorationLine: 'underline' }}>{t.t}</Txt>
            return <Txt key={i}>{t.t}</Txt>
          })}
        </Txt>
      ))}
    </Txt>
  )
}

export function OrderBubble({ order, wide }: { order: OrderCard; wide?: boolean }) {
  const { c } = useTheme()
  const router = useRouter()
  const now = useNow()
  const d = due({ due_at: order.due_at, delivered_at: order.delivered_at, standing: order.delivered_at ? 'done' : Date.parse(order.due_at) < now ? 'late' : 'open' })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open order ${order.number}`}
      onPress={() => router.push(`/orders/${order.id}`)}
      style={({ pressed }) => ({ borderRadius: 16, padding: space[3], gap: 6, borderWidth: 1, borderColor: c.border, width: wide ? undefined : 250, marginTop: wide ? 0 : space[2], backgroundColor: pressed ? c.surfacePressed : wide ? c.surface : c.background })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <Icon name="document-text-outline" size={16} color={c.infoText} />
        <Text v="subhead" style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
          {order.number}
        </Text>
        <Icon name="chevron-forward" size={14} color={c.borderStrong} />
      </View>
      <Text v="footnote" tone="secondary" numberOfLines={1}>
        {order.client} · {order.address}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <Pill label={statusLabel(order.status)} tone={toneOfStatus(order.status)} />
        <Text v="caption" tone={d.tone === 'muted' ? 'muted' : d.tone} style={{ fontWeight: '500' }}>
          {d.text}
        </Text>
      </View>
    </Pressable>
  )
}

export function Badge({ count, tone }: { count: number; tone?: 'accent' | 'muted' }) {
  const { c } = useTheme()
  const bg = tone === 'muted' ? c.surfaceMuted : c.accent
  const fg = tone === 'muted' ? c.textSecondary : '#FFFFFF'
  return (
    <View style={{ minWidth: 22, height: 22, borderRadius: radius.pill, backgroundColor: bg, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' }}>
      <Txt style={[type.caption as TextStyle, { color: fg, fontWeight: '600', fontVariant: ['tabular-nums'] }]}>{count > 99 ? '99+' : count}</Txt>
    </View>
  )
}
