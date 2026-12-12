import * as Haptics from 'expo-haptics'
import { useMemo, useState } from 'react'
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSession } from '@/auth/session'
import { useChatPeople, useChatSetting, useConversations, useNewGroup, useOpenDirect, usePresence } from '@/data/hooks'
import type { ChatPerson, Conversation, Presence } from '@/data/types'
import { layout, radius, space, useTheme } from '@/theme'
import { Badge, ConvAvatar, listTime, openConversation, presenceTone, PRESENCE_WORD } from '@/ui/chat'
import { Avatar, Button, Card, EmptyState, Failed, Field, FilterChip, Icon, ListRow, Loading, PillHeader, SearchBar, Segmented, Sheet, TAB_CLEARANCE, Text } from '@/ui/kit'
import { useNow } from '@/ui/now'

type Filter = 'all' | 'unread' | 'direct' | 'groups' | 'orders'

const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['unread', 'Unread'],
  ['direct', 'Direct'],
  ['groups', 'Groups'],
  ['orders', 'Orders'],
]

const fits = (f: Filter, c: Conversation) =>
  f === 'all' ? true : f === 'unread' ? c.unread > 0 : f === 'direct' ? c.kind === 'direct' : f === 'groups' ? c.kind === 'group' || c.kind === 'room' || c.kind === 'announce' : c.kind === 'order'

export default function Chat() {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const { me } = useSession()
  const now = useNow()
  const q = useConversations()
  const people = useChatPeople()
  const [filter, setFilter] = useState<Filter>('all')
  const [text, setText] = useState('')
  const [compose, setCompose] = useState(false)
  const [menu, setMenu] = useState<Conversation | null>(null)
  const open = useOpenDirect()
  const list = useMemo(() => [...(q.data ?? [])].sort((a, b) => (b.last_message_at ?? '').localeCompare(a.last_message_at ?? '')), [q.data])
  const ids = useMemo(() => [...list.flatMap((x) => (x.direct_with ? [x.direct_with] : [])), ...(people.data ?? []).map((p) => p.account_id)], [list, people.data])
  const presence = usePresence(ids)
  const by = useMemo(() => new Map((presence.data ?? []).map((p) => [p.account_id, p])), [presence.data])
  const needle = text.trim().toLowerCase()
  const shown = list.filter((x) => fits(filter, x) && (!needle || x.title.toLowerCase().includes(needle) || (x.last_message?.line ?? '').toLowerCase().includes(needle)))
  const pinned = shown.filter((x) => x.pinned)
  const rest = shown.filter((x) => !x.pinned)
  const unread = list.reduce((n, x) => n + (x.muted ? 0 : x.unread), 0)
  const unreadChats = list.filter((x) => x.unread > 0).length
  const talking = new Set(list.flatMap((x) => (x.direct_with ? [x.direct_with] : [])))
  const strangers = needle ? (people.data ?? []).filter((p) => !talking.has(p.account_id) && p.name.toLowerCase().includes(needle)) : []
  const active = (people.data ?? []).filter((p) => {
    const s = by.get(p.account_id)?.state
    return s === 'in' || s === 'working' || s === 'break'
  })
  const startWith = (p: ChatPerson) =>
    open.mutate(p.account_id, {
      onSuccess: (conv) => {
        setCompose(false)
        openConversation(conv.id)
      },
      onError: (e) => Alert.alert('Could not start the chat', e.message),
    })
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <PillHeader
        title="Chat"
        icon="chatbubbles-outline"
        menu
        sub={q.data ? (unread ? undefined : 'All caught up') : undefined}
        status={unread ? `${unread} unread in ${unreadChats} ${unreadChats === 1 ? 'chat' : 'chats'}` : undefined}
        right={
          <Pressable accessibilityRole="button" accessibilityLabel="New message" onPress={() => setCompose(true)} hitSlop={6} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.surfacePressed : 'transparent' })}>
            <Icon name="create-outline" size={22} color={c.text} />
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_CLEARANCE + space[4] }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.textMuted} />}
      >
        <View style={{ paddingHorizontal: layout.gutter }}>
          <SearchBar value={text} onChange={setText} placeholder="Search chats and people" />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2], paddingHorizontal: layout.gutter, paddingVertical: space[3] }}>
          {FILTERS.map(([k, label]) => (
            <FilterChip key={k} label={label} on={filter === k} count={k === 'unread' && unreadChats ? unreadChats : undefined} onPress={() => setFilter(k)} />
          ))}
        </ScrollView>
        {filter === 'all' && !needle && active.length ? (
          <View style={{ paddingBottom: space[3] }}>
            <Text v="label" tone="muted" style={{ paddingHorizontal: layout.gutter, paddingBottom: space[2] }}>
              In today · {active.length}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[4], paddingHorizontal: layout.gutter }}>
              {active.map((p) => (
                <Pressable key={p.account_id} accessibilityRole="button" accessibilityLabel={`Message ${p.name}, ${by.get(p.account_id)?.sentence ?? ''}`} onPress={() => startWith(p)} style={({ pressed }) => ({ alignItems: 'center', gap: 6, width: 60, opacity: pressed ? 0.7 : 1 })}>
                  <Avatar name={p.name} size={44} presence={presenceTone(by.get(p.account_id)?.state, c)} />
                  <Text v="caption" tone="secondary" numberOfLines={1} style={{ fontWeight: '500' }}>
                    {p.name.split(' ')[0]}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
        <View style={{ paddingHorizontal: layout.gutter, gap: space[4] }}>
          {q.isPending ? (
            <Loading />
          ) : q.error ? (
            <Failed error={q.error} onRetry={() => void q.refetch()} />
          ) : !shown.length && !strangers.length ? (
            <EmptyState
              icon={needle ? 'search-outline' : filter === 'unread' ? 'checkmark-done-outline' : 'chatbubbles-outline'}
              title={needle ? 'Nothing matches' : filter === 'unread' ? "You're all caught up" : 'No chats here yet'}
              text={needle ? 'Try a first name, a group or words from a message.' : filter === 'unread' ? 'New messages show up here first.' : 'Start a chat with anyone in the team.'}
              action={needle ? undefined : 'New message'}
              onAction={() => setCompose(true)}
            />
          ) : (
            <>
              {pinned.length ? <Group label="Pinned" items={pinned} by={by} me={me?.account_id ?? ''} now={now} onLong={setMenu} /> : null}
              {rest.length ? <Group label={pinned.length ? 'Recent' : undefined} items={rest} by={by} me={me?.account_id ?? ''} now={now} onLong={setMenu} /> : null}
              {strangers.length ? (
                <View style={{ gap: space[2] }}>
                  <Text v="label" tone="muted">
                    Start a new chat
                  </Text>
                  <Card flush>
                    {strangers.map((p, i) => (
                      <ListRow key={p.account_id} title={p.name} subtitle={by.get(p.account_id)?.sentence} leading={<Avatar name={p.name} size={40} presence={presenceTone(by.get(p.account_id)?.state, c)} />} chevron last={i === strangers.length - 1} onPress={() => startWith(p)} />
                    ))}
                  </Card>
                </View>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      <Compose open={compose} onClose={() => setCompose(false)} people={people.data ?? []} by={by} onPerson={startWith} busy={open.isPending} />
      {menu ? <RowMenu conv={menu} onClose={() => setMenu(null)} /> : null}
    </View>
  )
}

function Group({ label, items, by, me, now, onLong }: { label?: string; items: Conversation[]; by: Map<string, Presence>; me: string; now: number; onLong: (c: Conversation) => void }) {
  return (
    <View style={{ gap: space[2] }}>
      {label ? (
        <Text v="label" tone="muted">
          {label}
        </Text>
      ) : null}
      <Card flush>
        {items.map((x, i) => (
          <ConvRow key={x.id} conv={x} presence={x.direct_with ? by.get(x.direct_with) : undefined} me={me} now={now} last={i === items.length - 1} onLong={() => onLong(x)} />
        ))}
      </Card>
    </View>
  )
}

function ConvRow({ conv, presence, me, now, last, onLong }: { conv: Conversation; presence?: Presence; me: string; now: number; last: boolean; onLong: () => void }) {
  const { c } = useTheme()
  const lm = conv.last_message
  const who = !lm ? '' : lm.author_id === me ? 'You: ' : conv.kind === 'direct' ? '' : `${(lm.author_name ?? '').split(' ')[0]}: `
  const line = !lm ? (conv.kind === 'order' ? 'Talk about this order with the team' : 'Say hello') : lm.removed ? `${who}Message removed` : `${who}${lm.line}`
  const hot = conv.unread > 0
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${conv.title}${hot ? `, ${conv.unread} unread` : ''}${conv.mentions ? ', mentions you' : ''}. ${line}`}
      onPress={() => openConversation(conv.id)}
      onLongPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
        onLong()
      }}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.surfacePressed : 'transparent', flexDirection: 'row', alignItems: 'center', paddingLeft: space[4], gap: space[3] })}
    >
      <ConvAvatar conv={conv} presence={presence} />
      <View style={{ flex: 1, paddingVertical: 14, paddingRight: space[4], borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <Text v="body" numberOfLines={1} style={{ flexShrink: 1, fontWeight: hot ? '600' : '500' }}>
            {conv.title}
          </Text>
          {conv.muted ? <Icon name="notifications-off-outline" size={14} color={c.textMuted} /> : null}
          <View style={{ flex: 1 }} />
          <Text v="caption" style={{ color: hot && !conv.muted ? c.accent : c.textMuted, fontWeight: hot ? '600' : '400' }}>
            {listTime(conv.last_message_at, now)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <Text v="footnote" numberOfLines={2} style={{ flex: 1, color: hot ? c.textSecondary : c.textMuted }}>
            {line}
          </Text>
          {conv.mentions ? (
            <View style={{ width: 22, height: 22, borderRadius: radius.pill, backgroundColor: c.warningSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text v="caption" style={{ color: c.warningText, fontWeight: '600' }}>
                @
              </Text>
            </View>
          ) : null}
          {hot ? <Badge count={conv.unread} tone={conv.muted ? 'muted' : 'accent'} /> : null}
        </View>
        {conv.kind === 'direct' && presence && presence.state !== 'off' ? (
          <Text v="caption" numberOfLines={1} style={{ color: presenceTone(presence.state, c) ?? c.textMuted, fontWeight: '500' }}>
            {presence.sentence}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}

function RowMenu({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const set = useChatSetting(conv.id)
  const run = (s: Parameters<typeof set.mutate>[0]) => set.mutate(s, { onSuccess: onClose, onError: (e) => Alert.alert('Could not change it', e.message) })
  return (
    <Sheet open onClose={onClose} title={conv.title} subtitle={conv.kind === 'direct' ? 'Direct message' : `${conv.member_count} people`}>
      <Card flush>
        <ListRow title={conv.pinned ? 'Unpin' : 'Pin to the top'} leading={<Icon name={conv.pinned ? 'pin' : 'pin-outline'} />} onPress={() => run({ kind: 'pin', on: !conv.pinned })} />
        <ListRow title={conv.muted ? 'Turn notifications on' : 'Mute for 8 hours'} leading={<Icon name={conv.muted ? 'notifications-outline' : 'notifications-off-outline'} />} onPress={() => run({ kind: 'mute', duration: conv.muted ? 'off' : 480 })} />
        <ListRow title="Hide from the list" subtitle="It comes back when someone writes" leading={<Icon name="eye-off-outline" />} last onPress={() => run({ kind: 'hide', on: true })} />
      </Card>
    </Sheet>
  )
}

function Compose({ open, onClose, people, by, onPerson, busy }: { open: boolean; onClose: () => void; people: ChatPerson[]; by: Map<string, Presence>; onPerson: (p: ChatPerson) => void; busy: boolean }) {
  const { c } = useTheme()
  const [mode, setMode] = useState<'one' | 'group'>('one')
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const group = useNewGroup()
  const needle = text.trim().toLowerCase()
  const rank = (p: ChatPerson) => ({ working: 0, in: 1, break: 2, leave: 3, off: 4 })[by.get(p.account_id)?.state ?? 'off']
  const list = people.filter((p) => !needle || p.name.toLowerCase().includes(needle)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  const close = () => {
    setText('')
    setTitle('')
    setPicked([])
    setMode('one')
    onClose()
  }
  const create = () =>
    group.mutate(
      { title, memberIds: picked },
      {
        onSuccess: (conv) => {
          close()
          openConversation(conv.id)
        },
        onError: (e) => Alert.alert('Could not create the group', e.message),
      },
    )
  return (
    <Sheet open={open} onClose={close} title={mode === 'one' ? 'New message' : 'New group'}>
      <Segmented
        options={[
          ['one', 'Message'],
          ['group', 'Group'],
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'group' ? <Field label="Group name" value={title} onChange={setTitle} placeholder="Weekend cover, Plano orders…" maxLength={80} /> : null}
      <SearchBar value={text} onChange={setText} placeholder="Search people" />
      <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled">
        <Card flush>
          {list.map((p, i) => {
            const pres = by.get(p.account_id)
            const on = picked.includes(p.account_id)
            return (
              <ListRow
                key={p.account_id}
                title={p.name}
                subtitle={pres ? pres.sentence : undefined}
                leading={<Avatar name={p.name} size={40} presence={presenceTone(pres?.state, c)} />}
                trailing={
                  mode === 'group' ? (
                    <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? c.accent : c.borderStrong} />
                  ) : pres ? (
                    <Text v="caption" tone="muted">
                      {PRESENCE_WORD[pres.state]}
                    </Text>
                  ) : undefined
                }
                last={i === list.length - 1}
                onPress={() => (mode === 'group' ? setPicked(on ? picked.filter((x) => x !== p.account_id) : [...picked, p.account_id]) : busy ? undefined : onPerson(p))}
              />
            )
          })}
        </Card>
      </ScrollView>
      {mode === 'group' ? (
        <Button
          label={picked.length ? `Create with ${picked.length} ${picked.length === 1 ? 'person' : 'people'}` : 'Create group'}
          disabled={!title.trim() || !picked.length}
          reason={!title.trim() ? 'Give the group a name first.' : !picked.length ? 'Pick at least one person.' : null}
          busy={group.isPending}
          onPress={create}
        />
      ) : null}
    </Sheet>
  )
}
