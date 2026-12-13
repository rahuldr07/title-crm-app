import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Alert, Pressable, ScrollView, TextInput, View, type TextStyle } from 'react-native'
import { useSession } from '@/auth/session'
import { useAddNote, useOpenOrderThread, useOrder, useOrderThread, useRemoveNote } from '@/data/hooks'
import type { OrderDetail } from '@/data/types'
import { layout, radius, space, statusLabel, toneOfStatus, type, useTheme } from '@/theme'
import { ago, clock, day, due } from '@/ui/format'
import { Avatar, Button, Card, EmptyState, Failed, Icon, ListRow, Loading, Note, Segmented, Text, TAB_CLEARANCE } from '@/ui/kit'
import { AssignSheet, type AssignTarget } from '@/ui/assign'
import { StageDots } from '@/ui/orders'
import { OrderFiles } from '@/ui/files'
import { feel } from '@/ui/haptics'
import { ActionBar } from '@/ui/moves'

type Part = 'work' | 'details' | 'activity' | 'notes'

export default function OrderPage() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const q = useOrder(id)
  const { c } = useTheme()
  const [part, setPart] = useState<Part>('work')
  const o = q.data
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: o?.number ?? '' }} />
      {q.isPending ? (
        <Loading />
      ) : !o ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <Head o={o} />
          <View style={{ paddingHorizontal: layout.gutter, paddingBottom: space[3] }}>
            <Segmented<Part>
              options={[
                ['work', 'Work'],
                ['details', 'Details'],
                ['activity', 'Activity'],
                ['notes', `Notes${o.notes.length ? ` ${o.notes.length}` : ''}`],
              ]}
              value={part}
              onChange={setPart}
            />
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: layout.gutter, paddingBottom: part === 'work' ? space[4] : TAB_CLEARANCE + space[8], gap: layout.cardGap }}>
            {part === 'work' ? <Work o={o} /> : part === 'details' ? <Details o={o} /> : part === 'activity' ? <ActivityList o={o} /> : <Notes o={o} />}
          </ScrollView>
          {part === 'work' ? <ActionBar o={o} /> : null}
        </>
      )}
    </View>
  )
}

function Head({ o }: { o: OrderDetail }) {
  const d = due(o)
  return (
    <View style={{ paddingHorizontal: layout.gutter, paddingBottom: space[4], gap: space[1] }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[2] }}>
        <Text v="title" numberOfLines={2} style={{ flex: 1 }}>
          {o.client_file_number ?? o.property_street}
        </Text>
        <Text v="footnote" tone={d.tone === 'muted' ? 'muted' : d.tone} style={{ fontWeight: '600', marginTop: 6 }}>
          {d.text}
        </Text>
      </View>
      <Text v="subhead" tone="secondary">
        {o.property_street}, {o.property_city}, {o.property_state}
      </Text>
      <Text v="footnote" tone="muted">
        {o.client_name} · {o.product_name} · {o.county_id} County
      </Text>
      <View style={{ marginTop: space[3] }}>
        <StageDots order={o} big />
      </View>
      <OrderChat orderId={o.id} />
    </View>
  )
}

function OrderChat({ orderId }: { orderId: string }) {
  const { c } = useTheme()
  const { has } = useSession()
  const on = has('chat.use')
  const t = useOrderThread(orderId, on)
  const open = useOpenOrderThread()
  if (!on) return null
  const n = t.data?.messages ?? 0
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={n ? `Order chat, ${n} messages` : 'Start an order chat'}
      disabled={open.isPending}
      onPress={() => open.mutate(orderId, { onSuccess: (conv) => router.push({ pathname: '/conversation/[id]', params: { id: conv.id } }), onError: (e) => Alert.alert('Could not open the chat', e.message) })}
      style={({ pressed }) => ({ marginTop: space[3], flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 48, borderRadius: radius.pill, paddingLeft: space[4], paddingRight: space[3], backgroundColor: pressed ? c.surfacePressed : c.surface })}
    >
      <Icon name="chatbubbles-outline" size={20} color={c.accent} />
      <Text v="subhead" style={{ flex: 1, fontWeight: '500' }}>
        {n ? 'Order chat' : 'Talk about this order'}
      </Text>
      {n ? (
        <Text v="footnote" tone="muted">
          {n} {n === 1 ? 'message' : 'messages'}
        </Text>
      ) : null}
      <Icon name="chevron-forward" size={16} color={c.borderStrong} />
    </Pressable>
  )
}

function Work({ o }: { o: OrderDetail }) {
  const { c } = useTheme()
  const { has } = useSession()
  const [target, setTarget] = useState<AssignTarget | null>(null)
  const step = o.stages.find((s) => s.stage === (o.resume_status ?? o.status))
  const canAssign = has('assign.manage') && !!step && step.status !== 'finished' && o.status !== 'sent'
  const returned = o.sent_back ? o.notes.at(-1) : undefined
  return (
    <>
      {!o.viewer?.targets.length && !o.viewer?.may_start && !o.viewer?.may_note && o.status !== 'sent' ? <Note title="View only" text="You can view this order. Only the people on it can change it." /> : null}
      {o.waiting ? <Note title={`${statusLabel(o.status)}${o.waiting.waiting_on ? `, waiting on the ${o.waiting.waiting_on}` : ''}`} text={`${o.waiting.reason ?? 'No reason given.'} Since ${ago(o.waiting.started_at)}.`} /> : null}
      {returned ? <Note title="Returned by QC" text={returned.body} /> : null}
      <Card hero style={{ gap: space[1] }}>
        <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
          {o.viewer?.targets.length ? 'Your step' : 'Where it is'}
        </Text>
        <Text v="headline">{o.status === 'sent' ? 'Sent to the client' : statusLabel(o.resume_status ?? o.status)}</Text>
        <Text v="subhead" tone="secondary">
          {step?.assignee_name
            ? `${step.assignee_name}${step.status === 'in_progress' ? ' is working on it' : ' has it next'}${step.working_since ? ` since ${clock(step.working_since)}` : ''}.`
            : o.status === 'sent'
              ? `Delivered ${o.delivered_at ? day(o.delivered_at) : ''} by ${o.delivery_method ?? 'email'}.`
              : 'Nobody has this stage yet.'}
        </Text>
        {canAssign && step ? (
          <Button
            label={step.assignee_name ? 'Give it to someone else' : 'Assign'}
            icon="person-add-outline"
            variant="secondary"
            size="md"
            style={{ marginTop: space[2] }}
            onPress={() => setTarget({ orderId: o.id, stage: step.stage, number: o.number, holderId: step.assignee_id ?? null, holderName: step.assignee_name ?? null })}
          />
        ) : null}
      </Card>
      <AssignSheet target={target} onClose={() => setTarget(null)} />
      {o.instructions ? (
        <Card style={{ gap: space[1] }}>
          <Text v="footnote" tone="muted">
            Client instructions
          </Text>
          <Text v="callout">{o.instructions}</Text>
        </Card>
      ) : null}
      <OrderFiles orderId={o.id} />
      <Card flush>
        {o.stages.map((s, i, a) => (
          <ListRow
            key={s.stage}
            compact
            title={statusLabel(s.stage)}
            subtitle={s.finished_at ? `${s.finished_by_name ?? 'Done'} · ${day(s.finished_at)} ${clock(s.finished_at)}` : s.assignee_name ? `${s.assignee_name}${s.status === 'in_progress' ? ', working' : ''}` : 'Not placed'}
            leading={<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: s.status === 'finished' ? c.text : s.status === 'unplaced' ? c.borderStrong : c.stage[toneOfStatus(s.stage)].solid }} />}
            trailing={<Text v="footnote" tone={s.status === 'finished' ? 'success' : s.status === 'in_progress' ? undefined : 'muted'} style={{ fontWeight: s.status === 'in_progress' ? '600' : '400' }}>{s.status === 'finished' ? 'Done' : s.status === 'in_progress' ? 'Working' : s.status === 'assigned' ? 'Assigned' : 'Waiting'}</Text>}
            last={i === a.length - 1}
          />
        ))}
      </Card>
    </>
  )
}

function Details({ o }: { o: OrderDetail }) {
  const rows: [string, [string, string | null | undefined][]][] = [
    [
      'Order',
      [
        ['Order number', o.number],
        ['Client file', o.client_file_number],
        ['Product', `${o.product_name} (${o.product_code})`],
        ['Tier', o.tier === 'standard' ? 'Standard' : o.tier === 'rush' ? 'Rush' : 'Priority'],
        ['Received', `${day(o.received_at)} ${clock(o.received_at)}`],
        ['Due', `${day(o.due_at)} ${clock(o.due_at)}`],
        ['Turnaround', `${o.turnaround_hours} hours`],
      ],
    ],
    [
      'Property',
      [
        ['Address', `${o.property_street}, ${o.property_city}, ${o.property_state} ${o.property_zip ?? ''}`.trim()],
        ['County', o.county_id],
        ['Parcel', o.parcel_number],
        ['Buyers', o.buyers.join(', ')],
        ['Sellers', o.sellers.join(', ')],
      ],
    ],
    ['Client', [['Name', o.client_name], ['Code', o.client_code]]],
  ]
  const costs = o.costs ?? []
  if (costs.length) rows.push([`Charges · $${costs.reduce((t, x) => t + Number(x.amount), 0).toFixed(2)}`, costs.map((x) => [`${x.description}${x.payee ? ` · ${x.payee}` : ''}`, `$${Number(x.amount).toFixed(2)}`])])
  return (
    <>
      {rows.map(([title, items]) => (
        <View key={title} style={{ gap: space[2] }}>
          <Text v="footnote" tone="muted" style={{ fontWeight: '600', marginTop: space[3], paddingHorizontal: space[1] }}>
            {title}
          </Text>
          <Card flush>
            {items
              .filter(([, v]) => v)
              .map(([k, v], i, a) => (
                <DetailRow key={k} label={k} value={v ?? ''} last={i === a.length - 1} />
              ))}
          </Card>
        </View>
      ))}
    </>
  )
}

function DetailRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', paddingHorizontal: space[4], paddingVertical: space[3], gap: space[4], borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <Text v="subhead" tone="muted" style={{ width: 110 }}>
        {label}
      </Text>
      <Text v="subhead" selectable style={{ flex: 1, textAlign: 'right' }}>
        {value}
      </Text>
    </View>
  )
}

function ActivityList({ o }: { o: OrderDetail }) {
  const { c } = useTheme()
  if (!o.activity.length) return <EmptyState icon="time-outline" title="No activity yet" text="Moves, notes and ratings show up here." />
  return (
    <Card>
      {o.activity.map((a, i) => (
        <View key={a.id} style={{ flexDirection: 'row', gap: space[3] }}>
          <View style={{ alignItems: 'center', width: 10 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: a.to_status_code ? c.stage[toneOfStatus(a.to_status_code)].solid : c.borderStrong }} />
            {i < o.activity.length - 1 ? <View style={{ flex: 1, width: 1, backgroundColor: c.border }} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: space[4], gap: 2 }}>
            <Text v="subhead">
              {a.actor_name ?? 'Someone'} {a.kind === 'created' ? 'took in the order' : a.kind === 'started' ? 'started work' : a.to_status_code ? `moved it to ${statusLabel(a.to_status_code)}` : a.kind}
            </Text>
            {a.reason ? (
              <Text v="footnote" tone="secondary">
                {a.reason}
              </Text>
            ) : null}
            <Text v="footnote" tone="muted">
              {day(a.occurred_at)} · {clock(a.occurred_at)}
            </Text>
          </View>
        </View>
      ))}
    </Card>
  )
}

function Notes({ o }: { o: OrderDetail }) {
  const { c } = useTheme()
  const { me } = useSession()
  const add = useAddNote()
  const remove = useRemoveNote()
  const drop = (id: string) =>
    Alert.alert('Remove this note?', 'Everyone on the order stops seeing it.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove.mutate({ order: o, noteId: id }, { onSuccess: () => feel('careful') }) },
    ])
  const [text, setText] = useState('')
  return (
    <>
      {o.notes.length ? (
        o.notes.map((n) => (
          <Card key={n.id} style={{ gap: space[2] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <Avatar name={n.author_name ?? '?'} size={24} />
              <Text v="subhead" style={{ fontWeight: '600', flex: 1 }}>
                {n.author_name ?? 'Someone'}
              </Text>
              <Text v="footnote" tone="muted">
                {ago(n.created_at)}
              </Text>
              {me && n.author_id === me.account_id ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Remove note" hitSlop={10} onPress={() => drop(n.id)}>
                  <Icon name="trash-outline" size={18} color={c.textMuted} />
                </Pressable>
              ) : null}
            </View>
            <Text v="callout">{n.body}</Text>
          </Card>
        ))
      ) : (
        <EmptyState icon="chatbox-ellipses-outline" title="No notes yet" text="Notes stay with the order for everyone who works on it." />
      )}
      {o.viewer?.may_note ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space[2], marginTop: space[2] }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Add a note"
            placeholderTextColor={c.textMuted}
            multiline
            accessibilityLabel="Add a note"
            style={[type.body as TextStyle, { flex: 1, minHeight: 52, maxHeight: 120, borderRadius: 26, backgroundColor: c.surface, paddingHorizontal: space[5], paddingTop: 14, paddingBottom: 14, color: c.text }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Save note"
            disabled={!text.trim() || add.isPending}
            onPress={() => add.mutate({ order: o, body: text.trim() }, { onSuccess: () => setText('') })}
            style={{ width: 52, height: 52, borderRadius: radius.pill, backgroundColor: text.trim() ? c.primary : c.surface, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow-up" color={text.trim() ? c.textOnPrimary : c.textMuted} />
          </Pressable>
        </View>
      ) : null}
    </>
  )
}
