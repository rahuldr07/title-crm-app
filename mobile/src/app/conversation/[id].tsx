import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams } from 'expo-router'
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type TextStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSession } from '@/auth/session'
import { source, useChatSetting, useConversation, useEditMessage, useMembers, useMessages, useOrders, useOrderThread, usePresence, useReact, useReadTo, useRemoveMessage, useSaveToNote, useSeen, useSend } from '@/data/hooks'
import type { ChatMessage, ChatPerson, Conversation, Mute, Presence, Reaction } from '@/data/types'
import { layout, radius, space, type, useTheme } from '@/theme'
import { clock } from '@/ui/format'
import { Body, clientId, ConvAvatar, EDIT_MINUTES, firstLine, OrderBubble, presenceTone, REACTIONS, rowsOf, type Row } from '@/ui/chat'
import { Avatar, Button, Card, EmptyState, Failed, fontStyle, Icon, ListRow, Loading, RoundButton, Segmented, Sheet, Text, Txt } from '@/ui/kit'
import { useNow } from '@/ui/now'

const SAY: Record<Reaction, string> = { '👍': 'Thumbs up', '✅': 'Done', '👀': 'Looking', '🙏': 'Thanks' }

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Thread key={id} id={id} />
}

function Thread({ id }: { id: string }) {
  const { c } = useTheme()
  const { me } = useSession()
  const mine = me?.account_id ?? ''
  const conv = useConversation(id)
  const q = useMessages(id)
  const members = useMembers(id)
  const presence = usePresence((members.data ?? []).map((m) => m.account_id))
  const by = useMemo(() => new Map((presence.data ?? []).map((p) => [p.account_id, p])), [presence.data])
  const [older, setOlder] = useState<ChatMessage[]>([])
  const [more, setMore] = useState<boolean | null>(null)
  const [unreadAfter, setUnreadAfter] = useState<number | null>(null)
  const [reply, setReply] = useState<ChatMessage | null>(null)
  const [editing, setEditing] = useState<ChatMessage | null>(null)
  const [acting, setActing] = useState<ChatMessage | null>(null)
  const [details, setDetails] = useState(false)
  const [failed, setFailed] = useState<string[]>([])
  const read = useReadTo(id)
  const send = useSend(id)
  const react = useReact(id)
  const now = useNow(30_000)
  const lastRead = useRef(0)

  const c0 = conv.data
  if (c0 && unreadAfter === null) setUnreadAfter(c0.unread ? c0.last_read_seq : -1)
  if (q.data && more === null) setMore(q.data.more)

  const all = useMemo(() => {
    const seen = new Set<number>()
    return [...older, ...(q.data?.messages ?? [])].filter((m) => (seen.has(m.seq) ? false : (seen.add(m.seq), true)))
  }, [older, q.data])
  const top = all[all.length - 1]
  const topSeq = top && !top.id.startsWith('pending-') ? top.seq : 0
  const readSeq = c0?.last_read_seq ?? Infinity
  const markRead = read.mutate
  useEffect(() => {
    if (topSeq > readSeq && topSeq > lastRead.current) {
      lastRead.current = topSeq
      markRead(topSeq)
    }
  }, [topSeq, readSeq, markRead])
  const rows = useMemo(() => rowsOf(all, now, unreadAfter !== null && unreadAfter >= 0 ? unreadAfter : null, mine).reverse(), [all, now, unreadAfter, mine])
  const bySeq = useMemo(() => new Map(all.map((m) => [m.seq, m])), [all])
  const names = useMemo(() => (members.data ?? []).map((m) => m.name), [members.data])
  const nameOf = (a: string) => (a === mine ? 'You' : (members.data ?? []).find((m) => m.account_id === a)?.name ?? 'Someone')
  const myLast = [...all].reverse().find((m) => m.author_id === mine && !m.id.startsWith('pending-') && !m.removed_at)
  const seen = useSeen(id, myLast?.seq ?? null)
  const loadEarlier = async () => {
    const first = all[0]
    if (!more || !first) return
    const page = await source.messages(id, first.seq)
    setOlder((o) => [...page.messages, ...o])
    setMore(page.more)
  }
  const toggle = (m: ChatMessage, e: Reaction) => {
    void Haptics.selectionAsync()
    react.mutate({ messageId: m.id, emoji: e, on: !(m.reactions[e] ?? []).includes(mine), me: mine })
  }
  const retry = (m: ChatMessage) => {
    setFailed((f) => f.filter((x) => x !== m.client_id))
    send.mutate({ body: m.body, clientId: m.client_id, replyToSeq: m.reply_to_seq, author: mine }, { onError: () => setFailed((f) => [...f, m.client_id]) })
  }

  const seenText = (() => {
    if (!myLast || !seen.data || !c0) return null
    const n = seen.data.seen.length
    if (c0.kind === 'direct') return n ? `Seen` : 'Sent'
    if (!n) return 'Sent'
    if (n === seen.data.total) return 'Seen by everyone'
    if (n <= 2) return `Seen by ${seen.data.seen.map((p) => p.name.split(' ')[0]).join(' and ')}`
    return `Seen by ${n} of ${seen.data.total}`
  })()

  const canPost = !!c0 && (c0.kind !== 'announce' || c0.role === 'owner')

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Header conv={c0} presence={c0?.direct_with ? by.get(c0.direct_with) : undefined} onInfo={() => setDetails(true)} />
      {c0?.order_id ? <OrderStrip orderId={c0.order_id} /> : null}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {q.isPending || conv.isPending ? (
          <Loading />
        ) : q.error || conv.error ? (
          <Failed error={q.error ?? conv.error} onRetry={() => void q.refetch()} />
        ) : (
          <FlatList
            inverted
            data={rows}
            keyExtractor={(r) => r.key}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{ paddingHorizontal: layout.gutter, paddingVertical: space[3] }}
            onEndReached={() => void loadEarlier()}
            onEndReachedThreshold={0.2}
            ListEmptyComponent={
              <View style={{ transform: [{ scaleY: -1 }] }}>
                <EmptyState icon="chatbubbles-outline" title={c0?.kind === 'order' ? 'Talk about this order' : 'Say hello'} text={c0?.kind === 'order' ? 'Everyone working on the order sees what you write here. Type # to link another order.' : 'Messages stay with the team. Type @ to mention someone or # to link an order.'} />
              </View>
            }
            ListFooterComponent={more ? <Text v="caption" tone="muted" style={{ textAlign: 'center', paddingVertical: space[3] }}>Loading earlier messages…</Text> : undefined}
            renderItem={({ item }) => (
              <RowView
                row={item}
                conv={c0!}
                me={mine}
                myName={me?.name ?? ''}
                names={names}
                nameOf={nameOf}
                quoted={item.k === 'msg' && item.m.reply_to_seq ? bySeq.get(item.m.reply_to_seq) : undefined}
                failed={item.k === 'msg' && failed.includes(item.m.client_id)}
                seenText={item.k === 'msg' && item.m.id === myLast?.id ? seenText : null}
                onLong={setActing}
                onReact={toggle}
                onRetry={retry}
              />
            )}
          />
        )}
        {c0 ? (
          canPost ? (
            <Composer
              conv={c0}
              me={mine}
              members={(members.data ?? []).filter((m) => m.account_id !== mine)}
              reply={reply}
              editing={editing}
              onDone={() => {
                setReply(null)
                setEditing(null)
              }}
              onFail={(cid) => setFailed((f) => [...f, cid])}
            />
          ) : (
            <ReadOnly />
          )
        ) : null}
      </KeyboardAvoidingView>
      {acting && c0 ? (
        <Actions
          m={acting}
          conv={c0}
          me={mine}
          nameOf={nameOf}
          onClose={() => setActing(null)}
          onReply={() => {
            setEditing(null)
            setReply(acting)
            setActing(null)
          }}
          onEdit={() => {
            setReply(null)
            setEditing(acting)
            setActing(null)
          }}
          onReact={(e) => {
            toggle(acting, e)
            setActing(null)
          }}
        />
      ) : null}
      {details && c0 ? <Details conv={c0} members={members.data ?? []} by={by} me={mine} onClose={() => setDetails(false)} /> : null}
    </View>
  )
}

function Header({ conv, presence, onInfo }: { conv?: Conversation; presence?: Presence; onInfo: () => void }) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const sub = !conv
    ? ''
    : conv.kind === 'direct'
      ? (presence?.sentence ?? 'Direct message')
      : conv.kind === 'announce'
        ? `Everyone · ${conv.member_count} people`
        : conv.kind === 'order'
          ? `Order chat · ${conv.member_count} people`
          : `${conv.kind === 'room' ? 'Team room' : 'Group'} · ${conv.member_count} people`
  const subColor = conv?.kind === 'direct' ? (presenceTone(presence?.state, c) ?? c.textMuted) : c.textMuted
  return (
    <View style={{ paddingTop: insets.top + space[2], paddingHorizontal: layout.gutter, paddingBottom: space[2], backgroundColor: c.background, flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
      <RoundButton icon="chevron-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/chat'))} />
      <Pressable accessibilityRole="button" accessibilityLabel={`${conv?.title ?? ''}, details`} onPress={onInfo} style={({ pressed }) => ({ flexShrink: 1, flexGrow: 1, minHeight: 52, borderRadius: radius.pill, backgroundColor: pressed ? c.surfacePressed : c.surface, paddingLeft: 5, paddingRight: space[4], flexDirection: 'row', alignItems: 'center', gap: space[3] })}>
        {conv ? <ConvAvatar conv={conv} presence={presence} size={40} /> : <View style={{ width: 40, height: 40 }} />}
        <View style={{ flexShrink: 1, paddingVertical: 6 }}>
          <Text v="headline" numberOfLines={1} accessibilityRole="header">
            {conv?.title ?? ''}
          </Text>
          <Text v="footnote" numberOfLines={1} style={{ color: subColor, fontWeight: conv?.kind === 'direct' && presence && presence.state !== 'off' ? '500' : '400' }}>
            {sub}
          </Text>
        </View>
      </Pressable>
      <RoundButton icon="ellipsis-horizontal" label="Conversation details" onPress={onInfo} />
    </View>
  )
}

function OrderStrip({ orderId }: { orderId: string }) {
  const t = useOrderThread(orderId)
  if (!t.data) return null
  return (
    <View style={{ paddingHorizontal: layout.gutter, paddingBottom: space[2], alignItems: 'stretch' }}>
      <OrderBubble order={t.data.card} wide />
    </View>
  )
}

function RowView({
  row,
  conv,
  me,
  myName,
  names,
  nameOf,
  quoted,
  failed,
  seenText,
  onLong,
  onReact,
  onRetry,
}: {
  row: Row
  conv: Conversation
  me: string
  myName: string
  names: string[]
  nameOf: (a: string) => string
  quoted?: ChatMessage
  failed: boolean
  seenText: string | null
  onLong: (m: ChatMessage) => void
  onReact: (m: ChatMessage, e: Reaction) => void
  onRetry: (m: ChatMessage) => void
}) {
  const { c } = useTheme()
  const lastTap = useRef(0)
  if (row.k === 'day')
    return (
      <View style={{ alignItems: 'center', paddingVertical: space[3] }}>
        <View style={{ paddingHorizontal: space[3], height: 26, borderRadius: radius.pill, backgroundColor: c.surface, justifyContent: 'center' }}>
          <Text v="caption" tone="muted" style={{ fontWeight: '500' }}>
            {row.label}
          </Text>
        </View>
      </View>
    )
  if (row.k === 'new')
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], paddingVertical: space[3] }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c.accent, opacity: 0.5 }} />
        <Text v="caption" style={{ color: c.accent, fontWeight: '600' }}>
          New messages
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: c.accent, opacity: 0.5 }} />
      </View>
    )
  const m = row.m
  const self = m.author_id === me
  const pending = m.id.startsWith('pending-')
  const group = conv.kind !== 'direct'
  const named = !self && m.mentions.includes(me)
  const r = 20
  const tight = 6
  const shape = self
    ? { borderTopLeftRadius: r, borderBottomLeftRadius: r, borderTopRightRadius: row.first ? r : tight, borderBottomRightRadius: row.last ? r : tight }
    : { borderTopRightRadius: r, borderBottomRightRadius: r, borderTopLeftRadius: row.first ? r : tight, borderBottomLeftRadius: row.last ? r : tight }
  const reacts = REACTIONS.filter((e) => (m.reactions[e] ?? []).length)
  const removed = !!m.removed_at
  return (
    <View style={{ paddingTop: row.first ? space[2] : 2, flexDirection: 'row', justifyContent: self ? 'flex-end' : 'flex-start', gap: space[2] }}>
      {!self && group ? <View style={{ width: 32, justifyContent: 'flex-end' }}>{row.last ? <Avatar name={nameOf(m.author_id)} size={32} /> : null}</View> : null}
      <View style={{ maxWidth: '80%', alignItems: self ? 'flex-end' : 'flex-start' }}>
        {!self && group && row.first ? (
          <Text v="caption" tone="secondary" style={{ fontWeight: '600', marginLeft: 12, marginBottom: 3 }}>
            {nameOf(m.author_id)}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${self ? 'You' : nameOf(m.author_id)}, ${clock(m.created_at)}: ${removed ? 'Message removed' : m.body}`}
          accessibilityHint="Double tap and hold for actions"
          disabled={pending || removed}
          delayLongPress={280}
          onLongPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
            onLong(m)
          }}
          onPress={() => {
            if (failed) return onRetry(m)
            const t = Date.now()
            if (t - lastTap.current < 300) onReact(m, '👍')
            lastTap.current = t
          }}
          style={({ pressed }) => [
            {
              backgroundColor: removed ? 'transparent' : self ? c.accentSoft : c.surface,
              borderWidth: removed || named ? 1 : 0,
              borderColor: named ? c.warning : c.border,
              paddingHorizontal: 14,
              paddingVertical: 9,
              opacity: pending ? 0.6 : pressed ? 0.85 : 1,
            },
            shape,
          ]}
        >
          {quoted ? (
            <View style={{ borderLeftWidth: 3, borderLeftColor: self ? c.accent : c.borderStrong, paddingLeft: space[2], marginBottom: 6, marginTop: 2 }}>
              <Text v="caption" style={{ fontWeight: '600', color: self ? c.accent : c.textSecondary }}>
                {nameOf(quoted.author_id)}
              </Text>
              <Text v="footnote" tone="muted" numberOfLines={2}>
                {quoted.removed_at ? 'Message removed' : firstLine(quoted.body)}
              </Text>
            </View>
          ) : null}
          {removed ? (
            <Text v="subhead" tone="muted" style={{ fontStyle: 'italic' }}>
              Message removed
            </Text>
          ) : (
            <Body body={m.body} names={names} me={myName} orders={m.orders} color={c.text} />
          )}
          {!removed && m.orders.slice(0, 2).map((o) => <OrderBubble key={o.id} order={o} />)}
          {row.last || m.edited_at ? (
            <Text v="caption" tone="muted" style={{ fontWeight: '400', marginTop: 3, alignSelf: 'flex-end', fontSize: 11 }}>
              {m.edited_at ? 'edited · ' : ''}
              {pending ? (failed ? 'Not sent' : 'Sending') : clock(m.created_at)}
            </Text>
          ) : null}
        </Pressable>
        {reacts.length && !removed ? (
          <View style={{ flexDirection: 'row', gap: 4, marginTop: -6, marginHorizontal: 8, flexWrap: 'wrap', justifyContent: self ? 'flex-end' : 'flex-start' }}>
            {reacts.map((e) => {
              const who = m.reactions[e] ?? []
              const on = who.includes(me)
              return (
                <Pressable
                  key={e}
                  accessibilityRole="button"
                  accessibilityLabel={`${SAY[e]}, ${who.length}: ${who.map(nameOf).join(', ')}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => onReact(m, e)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 3, height: 24, paddingHorizontal: 7, borderRadius: radius.pill, backgroundColor: on ? c.accentSoft : c.surfaceRaised, borderWidth: 1.5, borderColor: on ? c.accent : c.background }}
                >
                  <Txt style={{ fontSize: 12 }}>{e}</Txt>
                  {who.length > 1 ? <Txt style={[type.caption as TextStyle, { color: c.textSecondary, fontSize: 11 }]}>{who.length}</Txt> : null}
                </Pressable>
              )
            })}
          </View>
        ) : null}
        {failed ? (
          <Pressable accessibilityRole="button" onPress={() => onRetry(m)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
            <Icon name="alert-circle" size={14} color={c.danger} />
            <Text v="caption" tone="danger">
              Not sent. Tap to try again
            </Text>
          </Pressable>
        ) : seenText ? (
          <Text v="caption" tone="muted" style={{ marginTop: 4, marginRight: 4, fontWeight: '400' }}>
            {seenText}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

function ReadOnly() {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ paddingHorizontal: layout.gutter, paddingTop: space[2], paddingBottom: insets.bottom + space[3], flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], backgroundColor: c.background }}>
      <Icon name="megaphone-outline" size={16} color={c.textMuted} />
      <Text v="footnote" tone="muted">
        Only the owners post here. React to show you have read it.
      </Text>
    </View>
  )
}

type Suggest = { kind: 'person'; q: string } | { kind: 'order'; q: string } | null

const suggestOf = (text: string): Suggest => {
  const at = /(^|\s)@([^@#\n]{0,24})$/.exec(text)
  if (at) return { kind: 'person', q: (at[2] ?? '').toLowerCase() }
  const hash = /(^|\s)#([A-Za-z0-9-]{0,16})$/.exec(text)
  if (hash) return { kind: 'order', q: hash[2] ?? '' }
  return null
}

function Composer({ conv, me, members, reply, editing, onDone, onFail }: { conv: Conversation; me: string; members: ChatPerson[]; reply: ChatMessage | null; editing: ChatMessage | null; onDone: () => void; onFail: (clientId: string) => void }) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const { has } = useSession()
  const [text, setText] = useState('')
  const [editOf, setEditOf] = useState<string | null>(null)
  const send = useSend(conv.id)
  const edit = useEditMessage(conv.id)
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  if (editing && editOf !== editing.id) {
    setEditOf(editing.id)
    setText(editing.body)
  }
  if (!editing && editOf) {
    setEditOf(null)
    setText('')
  }
  const s = suggestOf(text)
  const orders = useOrders({ view: has('orders.view.all') ? 'open' : 'mine_now', q: s?.kind === 'order' ? s.q : '' })
  const people = s?.kind === 'person' ? [...members.filter((p) => p.name.toLowerCase().split(' ').some((w) => w.startsWith(s.q)) || p.name.toLowerCase().startsWith(s.q)), ...(conv.kind !== 'direct' && 'here'.startsWith(s.q) ? [{ account_id: 'here', name: 'here' }] : [])].slice(0, 5) : []
  const orderHits = s?.kind === 'order' ? (orders.data?.rows ?? []).slice(0, 5) : []
  const pick = (word: string) => {
    setText((t) => t.replace(/(^|\s)[@#][^@#\n]*$/, (_all, lead: string) => `${lead}${word} `))
    input.current?.focus()
  }
  const body = text.trim()
  const go = () => {
    if (!body) return
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    if (editing) {
      edit.mutate({ messageId: editing.id, body }, { onError: (e) => Alert.alert('Could not edit it', e.message) })
    } else {
      const cid = clientId()
      send.mutate({ body, clientId: cid, replyToSeq: reply?.seq ?? null, author: me }, { onError: () => onFail(cid) })
    }
    setText('')
    onDone()
  }
  const banner = editing ? { icon: 'create-outline' as const, title: 'Editing your message', line: firstLine(editing.body) } : reply ? { icon: 'return-up-back-outline' as const, title: `Replying to ${reply.author_id === me ? 'yourself' : (members.find((p) => p.account_id === reply.author_id)?.name ?? 'someone')}`, line: reply.removed_at ? 'Message removed' : firstLine(reply.body) } : null
  return (
    <View style={{ paddingHorizontal: layout.gutter, paddingTop: space[2], paddingBottom: insets.bottom + space[2], backgroundColor: c.background, gap: space[2] }}>
      {people.length || orderHits.length ? (
        <Card flush>
          <Text v="caption" tone="muted" style={{ paddingHorizontal: space[4], paddingTop: space[3] }}>
            {people.length ? 'People in this chat' : 'Orders you can see'}
          </Text>
          {people.map((p, i) => (
            <ListRow key={p.account_id} compact title={p.account_id === 'here' ? '@here' : p.name} subtitle={p.account_id === 'here' ? 'Everyone in this chat who is checked in' : undefined} leading={p.account_id === 'here' ? <Icon name="people-outline" /> : <Avatar name={p.name} size={32} />} last={i === people.length - 1} onPress={() => pick(p.account_id === 'here' ? '@here' : `@${p.name}`)} />
          ))}
          {orderHits.map((o, i) => (
            <ListRow key={o.id} compact title={`#${o.number}`} subtitle={`${o.client_name} · ${o.property_city}`} leading={<Icon name="document-text-outline" />} last={i === orderHits.length - 1} onPress={() => pick(`#${o.number}`)} />
          ))}
        </Card>
      ) : null}
      {banner ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingLeft: space[4], paddingRight: space[2], paddingVertical: space[2], borderRadius: 18, backgroundColor: c.surface }}>
          <Icon name={banner.icon} size={18} color={c.accent} />
          <View style={{ flex: 1 }}>
            <Text v="caption" style={{ color: c.accent, fontWeight: '600' }}>
              {banner.title}
            </Text>
            <Text v="footnote" tone="muted" numberOfLines={1}>
              {banner.line}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={8} onPress={onDone} style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" size={18} color={c.textMuted} />
          </Pressable>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space[2], borderRadius: 26, backgroundColor: c.surface, paddingLeft: space[4], paddingRight: 6, paddingVertical: 6, minHeight: 52, borderWidth: 1, borderColor: c.border }}>
        <TextInput
          ref={input}
          value={text}
          onChangeText={setText}
          placeholder={conv.kind === 'direct' ? `Message ${conv.title.split(' ')[0]}` : `Message ${conv.title}`}
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={4000}
          accessibilityLabel="Message"
          style={[fontStyle(type.body as TextStyle), { flex: 1, color: c.text, maxHeight: 132, paddingTop: 9, paddingBottom: 9, outlineWidth: 0 }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={editing ? 'Save the edit' : 'Send'}
          accessibilityState={{ disabled: !body }}
          disabled={!body}
          onPress={go}
          style={({ pressed }) => ({ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: body ? c.accent : c.surfaceMuted, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
        >
          <Icon name={editing ? 'checkmark' : 'arrow-up'} size={20} color={body ? '#FFFFFF' : c.textMuted} />
        </Pressable>
      </View>
    </View>
  )
}

function Actions({ m, conv, me, nameOf, onClose, onReply, onEdit, onReact }: { m: ChatMessage; conv: Conversation; me: string; nameOf: (a: string) => string; onClose: () => void; onReply: () => void; onEdit: () => void; onReact: (e: Reaction) => void }) {
  const { c } = useTheme()
  const now = useNow(15_000)
  const remove = useRemoveMessage(conv.id)
  const save = useSaveToNote()
  const self = m.author_id === me
  const left = EDIT_MINUTES - Math.floor((now - Date.parse(m.created_at)) / 60_000)
  const askRemove = () => {
    const go = () => remove.mutate(m.id, { onSuccess: onClose, onError: (e) => Alert.alert('Could not remove it', e.message) })
    if (Platform.OS === 'web') return go()
    Alert.alert('Remove this message?', 'Everyone in the chat sees "Message removed" in its place.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: go },
    ])
  }
  const working = m.orders.filter((o) => o.works)
  return (
    <Sheet open onClose={onClose} title={self ? 'Your message' : nameOf(m.author_id)} subtitle={`${clock(m.created_at)}${m.edited_at ? ', edited' : ''}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: c.surface, borderRadius: radius.pill, padding: 6 }}>
        {REACTIONS.map((e) => {
          const on = (m.reactions[e] ?? []).includes(me)
          return (
            <Pressable key={e} accessibilityRole="button" accessibilityLabel={`React with ${SAY[e]}`} accessibilityState={{ selected: on }} onPress={() => onReact(e)} style={({ pressed }) => ({ width: 60, height: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accentSoft : pressed ? c.surfacePressed : 'transparent' })}>
              <Txt style={{ fontSize: 26 }}>{e}</Txt>
            </Pressable>
          )
        })}
      </View>
      <View style={{ paddingHorizontal: space[4], paddingVertical: space[3], borderRadius: 18, backgroundColor: c.surfaceMuted }}>
        <Text v="subhead" numberOfLines={4}>
          {m.body}
        </Text>
      </View>
      <Card flush>
        <ListRow title="Reply" leading={<Icon name="return-up-back-outline" />} onPress={onReply} last={!self && !working.length} />
        {working.map((o, i) => (
          <ListRow key={o.id} title={`Save to ${o.number} notes`} subtitle="Adds this message to the order's internal notes" leading={<Icon name="bookmark-outline" />} last={!self && i === working.length - 1} onPress={() => save.mutate({ messageId: m.id, orderId: o.id }, { onSuccess: onClose, onError: (e) => Alert.alert('Could not save it', e.message) })} />
        ))}
        {self ? (
          <>
            <ListRow title="Edit" subtitle={left > 0 ? `You can edit for ${left} more ${left === 1 ? 'minute' : 'minutes'}` : `Messages can be edited for ${EDIT_MINUTES} minutes`} leading={<Icon name="create-outline" />} onPress={left > 0 ? onEdit : undefined} />
            <ListRow title="Remove" danger leading={<Icon name="trash-outline" color={c.dangerText} />} last onPress={askRemove} />
          </>
        ) : null}
      </Card>
    </Sheet>
  )
}

const MUTES: [string, string, Mute][] = [
  ['off', 'On', 'off'],
  ['60', 'Mute 1h', 60],
  ['480', 'Mute 8h', 480],
  ['forever', 'Off', 'forever'],
]

function Details({ conv, members, by, me, onClose }: { conv: Conversation; members: ChatPerson[]; by: Map<string, Presence>; me: string; onClose: () => void }) {
  const { c } = useTheme()
  const set = useChatSetting(conv.id)
  const muteKey = !conv.muted ? 'off' : conv.muted_until ? '480' : 'forever'
  const [mute, setMute] = useState(muteKey)
  const run = (s: Parameters<typeof set.mutate>[0], after?: () => void) => set.mutate(s, { onSuccess: after, onError: (e) => Alert.alert('Could not change it', e.message) })
  const sorted = [...members].sort((a, b) => (a.account_id === me ? -1 : b.account_id === me ? 1 : a.name.localeCompare(b.name)))
  return (
    <Sheet open onClose={onClose} title={conv.title} subtitle={conv.kind === 'direct' ? 'Direct message' : `${conv.member_count} people`}>
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: space[4] }}>
        <View style={{ gap: space[2] }}>
          <Text v="label" tone="secondary">
            Notifications
          </Text>
          <Segmented
            options={MUTES.map(([k, l]) => [k, l] as const)}
            value={mute}
            onChange={(k) => {
              setMute(k)
              const m = MUTES.find((x) => x[0] === k)
              if (m) run({ kind: 'mute', duration: m[2] })
            }}
          />
        </View>
        <Card flush>
          <ListRow title={conv.pinned ? 'Unpin from the top' : 'Pin to the top'} leading={<Icon name={conv.pinned ? 'pin' : 'pin-outline'} />} onPress={() => run({ kind: 'pin', on: !conv.pinned }, onClose)} />
          {conv.order_id ? <ListRow title="Open the order" leading={<Icon name="document-text-outline" />} chevron onPress={() => { onClose(); router.push(`/orders/${conv.order_id}`) }} /> : null}
          <ListRow title="Hide this chat" subtitle="It comes back when someone writes" leading={<Icon name="eye-off-outline" />} last={conv.kind !== 'group'} onPress={() => run({ kind: 'hide', on: true }, () => { onClose(); router.back() })} />
          {conv.kind === 'group' ? <ListRow title="Leave the group" danger leading={<Icon name="exit-outline" color={c.dangerText} />} last onPress={() => run({ kind: 'leave' }, () => { onClose(); router.back() })} /> : null}
        </Card>
        {conv.kind !== 'direct' ? (
          <View style={{ gap: space[2] }}>
            <Text v="label" tone="secondary">
              People · {members.length}
            </Text>
            <Card flush>
              {sorted.map((p, i) => {
                const pres = by.get(p.account_id)
                return <ListRow key={p.account_id} title={p.account_id === me ? `${p.name} (you)` : p.name} subtitle={pres?.sentence} leading={<Avatar name={p.name} size={36} presence={presenceTone(pres?.state, c)} />} last={i === sorted.length - 1} />
              })}
            </Card>
          </View>
        ) : null}
        {conv.kind === 'direct' ? <Button label="Done" variant="secondary" onPress={onClose} /> : null}
      </ScrollView>
    </Sheet>
  )
}
