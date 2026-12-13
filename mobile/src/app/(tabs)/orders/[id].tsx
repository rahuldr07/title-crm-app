import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Alert, Pressable, ScrollView, TextInput, View, type TextStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSession } from '@/auth/session'
import { useAddNote, useMove, useOpenOrderThread, useOrder, useOrderThread, useStart } from '@/data/hooks'
import type { OrderDetail, Target } from '@/data/types'
import { layout, radius, space, statusLabel, toneOfStatus, type, useTheme } from '@/theme'
import { ago, clock, day, due } from '@/ui/format'
import { Avatar, Button, Card, EmptyState, Failed, Icon, ListRow, Loading, Note, Segmented, Linger, Sheet, Text , TAB_CLEARANCE } from '@/ui/kit'
import { AssignSheet, type AssignTarget } from '@/ui/assign'
import { StageDots } from '@/ui/orders'
import { OrderFiles } from '@/ui/files'
import { feel } from '@/ui/haptics'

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
      {o.waiting ? <Note title={`On hold${o.waiting.waiting_on ? `, waiting on ${o.waiting.waiting_on}` : ''}`} text={`${o.waiting.reason ?? 'No reason given.'} Since ${ago(o.waiting.started_at)}.`} /> : null}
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
  const add = useAddNote()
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

const moveLabel = (from: string, t: Target) => {
  if (t.code === 'on_hold') return 'Put on hold'
  if (t.code === 'sent') return 'Mark sent'
  if (from === 'on_hold') return `Resume ${statusLabel(t.code).toLowerCase()}`
  if (t.kind === 'exception') return `Return to ${statusLabel(t.code).toLowerCase()}`
  if (from.endsWith('_qc')) return 'Pass and send on'
  return `Finish and send to ${statusLabel(t.code)}`
}

function ActionBar({ o }: { o: OrderDetail }) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const move = useMove()
  const start = useStart()
  const [more, setMore] = useState(false)
  const [asking, setAsking] = useState<Target | null>(null)
  const targets = o.viewer?.targets ?? []
  const main = targets.find((t) => t.kind !== 'exception')
  const others = targets.filter((t) => t !== main)
  const stage = o.stages.find((s) => s.stage === o.status)
  const mayStart = o.viewer?.may_start && stage && stage.status !== 'in_progress'
  if (!main && !mayStart) {
    const why = Object.values(o.viewer?.refusals ?? {})[0]
    return why ? (
      <View style={{ paddingHorizontal: layout.gutter, paddingTop: space[3], paddingBottom: Math.max(insets.bottom, 12) + 4 + 68 + space[3], backgroundColor: c.background }}>
        <Text v="footnote" tone="muted">
          {why}
        </Text>
      </View>
    ) : null
  }
  const go = (t: Target, extra?: { reason?: string; score?: number }) => {
    if ((t.needs_reason && !extra?.reason) || (t.needs_rating && !extra?.score)) return setAsking(t)
    move.mutate(
      { order: o, input: { to: t.code, reason: extra?.reason, score: extra?.score } },
      {
        onSuccess: () => {
          setAsking(null)
          feel(t.code === 'on_hold' ? 'careful' : 'done')
        },
        onError: (e) => Alert.alert('Not moved', e.message),
      },
    )
  }
  return (
    <View style={{ flexDirection: 'row', gap: space[2], paddingHorizontal: layout.gutter, paddingTop: space[3], paddingBottom: Math.max(insets.bottom, 12) + 4 + 68 + space[3], backgroundColor: c.background }}>
      {others.length ? (
        <Pressable accessibilityRole="button" accessibilityLabel="More moves" onPress={() => setMore(true)} style={{ width: 52, height: 52, borderRadius: radius.pill, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="ellipsis-horizontal" color={c.text} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        {mayStart ? (
          <Button label={`Start ${statusLabel(o.status).toLowerCase()}`} icon="play" busy={start.isPending} onPress={() => start.mutate({ order: o, stage: stage.stage }, { onError: (e) => Alert.alert('Not started', e.message) })} />
        ) : main ? (
          <Button label={moveLabel(o.status, main)} busy={move.isPending && !asking} onPress={() => go(main)} />
        ) : null}
      </View>
      <Sheet open={more} onClose={() => setMore(false)} title="More moves">
        <Card flush>
          {others.map((t, i, a) => (
            <ListRow key={t.code} compact title={moveLabel(o.status, t)} leading={<Icon name={t.code === 'on_hold' ? 'pause-circle-outline' : 'return-up-back-outline'} color={c.textSecondary} />} onPress={() => (setMore(false), go(t))} last={i === a.length - 1} />
          ))}
        </Card>
        <Button label="Cancel" variant="ghost" onPress={() => setMore(false)} />
      </Sheet>
      <Linger>
        {asking ? <AskSheet target={asking} from={o.status} busy={move.isPending} onClose={() => setAsking(null)} onSubmit={(x) => go(asking, x)} /> : null}
      </Linger>
    </View>
  )
}

function AskSheet({ target, from, busy, onClose, onSubmit }: { target: Target; from: string; busy: boolean; onClose: () => void; onSubmit: (x: { reason?: string; score?: number }) => void }) {
  const { c } = useTheme()
  const [reason, setReason] = useState('')
  const [score, setScore] = useState<number | null>(null)
  const ok = (!target.needs_reason || reason.trim().length > 2) && (!target.needs_rating || score !== null)
  return (
    <Sheet open onClose={onClose} title={moveLabel(from, target)} subtitle={target.needs_rating ? 'Rate the work you checked.' : 'Say why, so the next person knows.'}>
      {target.needs_rating ? (
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`Score ${n}`}
              accessibilityState={{ selected: score === n }}
              onPress={() => setScore(n)}
              style={{ flex: 1, height: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', backgroundColor: score === n ? c.primary : c.surfaceMuted }}
            >
              <Text v="headline" style={{ color: score === n ? c.textOnPrimary : c.text }}>
                {n}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {target.needs_reason ? (
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder={target.code === 'on_hold' ? 'What are you waiting for?' : 'What needs fixing?'}
          placeholderTextColor={c.textMuted}
          multiline
          autoFocus
          accessibilityLabel="Reason"
          style={[type.body as TextStyle, { minHeight: 88, borderRadius: radius.card, borderWidth: 1, borderColor: c.borderStrong, padding: space[3], color: c.text, backgroundColor: c.surface, textAlignVertical: 'top' }]}
        />
      ) : null}
      <Button label={target.code === 'on_hold' ? 'Put on hold' : 'Confirm'} disabled={!ok} busy={busy} onPress={() => onSubmit({ reason: reason.trim() || undefined, score: score ?? undefined })} />
      <Button label="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  )
}
