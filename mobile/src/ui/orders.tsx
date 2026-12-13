import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import type { Order } from '@/data/types'
import { isWaitCode, layout, radius, space, STAGES, statusLabel, statusShort, toneOfStatus, useTheme } from '@/theme'
import { due } from './format'
import { Avatar, Icon, ListRow, Pill, Text, Press, type IconName } from './kit'

export const at = (o: Order) => (isWaitCode(o.status) ? (o.resume_status ?? 'search') : o.status)

export function StageDots({ order, big }: { order: Order; big?: boolean }) {
  const { c } = useTheme()
  const current = at(order)
  const idx = order.status === 'sent' ? STAGES.length : STAGES.indexOf(current as (typeof STAGES)[number])
  const size = big ? 24 : 10
  const nowSize = big ? 24 : 14
  return (
    <View style={{ flexDirection: big ? 'column' : 'row', alignItems: big ? 'stretch' : 'center', gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: big ? 'space-between' : 'flex-start' }}>
        {STAGES.map((s, i) => {
          const tone = c.stage[toneOfStatus(s)]
          const done = i < idx
          const now = i === idx
          return (
            <View key={s} style={{ flexDirection: 'row', alignItems: 'center', flex: big && i < STAGES.length - 1 ? 1 : undefined }}>
              <View
                accessibilityLabel={`${statusLabel(s)}${done ? ', done' : now ? ', current' : ''}`}
                style={{
                  width: now ? nowSize : size,
                  height: now ? nowSize : size,
                  borderRadius: radius.dot,
                  backgroundColor: done ? c.stage.sent.solid : now ? tone.solid : c.surface,
                  borderWidth: now ? (big ? 4 : 3) : done ? 0 : 1.5,
                  borderColor: now ? tone.soft : c.borderStrong,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              />
              {i < STAGES.length - 1 ? <View style={{ height: big ? 2 : 1, width: big ? undefined : 6, flex: big ? 1 : undefined, backgroundColor: c.border }} /> : null}
            </View>
          )
        })}
        {!big ? (
          <Text v="caption" style={{ marginLeft: 8, color: c.stage[toneOfStatus(current)].text, fontWeight: '700' }}>
            {order.status === 'sent' ? 'Sent' : isWaitCode(order.status) ? statusLabel(order.status) : statusLabel(current)}
          </Text>
        ) : null}
      </View>
      {big ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {STAGES.map((s) => (
            <Text key={s} v="caption" tone={s === current ? undefined : 'muted'} style={{ width: 52, textAlign: 'center', marginHorizontal: -14 }}>
              {statusShort(s)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  )
}

export function StageBar({ order }: { order: Order }) {
  const { c } = useTheme()
  const current = at(order)
  const idx = order.status === 'sent' ? STAGES.length : STAGES.indexOf(current as (typeof STAGES)[number])
  const tone = c.stage[toneOfStatus(current)]
  const label = order.status === 'sent' ? 'Sent' : isWaitCode(order.status) ? `${statusLabel(order.status)}, waiting at ${statusLabel(current).toLowerCase()}` : statusLabel(current)
  const nowColor = isWaitCode(order.status) ? c.warning : tone.solid
  return (
    <View style={{ gap: 8 }} accessibilityLabel={`${label}, step ${Math.min(idx + 1, STAGES.length)} of ${STAGES.length}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 7, height: 7, borderRadius: radius.dot, backgroundColor: nowColor }} />
        <Text v="footnote" style={{ fontWeight: '500', flex: 1 }}>
          {label}
        </Text>
        <Text v="footnote" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
          {order.status === 'sent' ? 'Done' : `${idx + 1} of ${STAGES.length}`}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {STAGES.map((s, i) => (
          <View key={s} style={{ flex: 1, height: 4, borderRadius: radius.dot, backgroundColor: i < idx ? c.text : i === idx ? nowColor : c.surfaceMuted, opacity: i < idx ? 0.8 : 1 }} />
        ))}
      </View>
    </View>
  )
}

type Who = { account_id: string; name: string }

export const isMine = (o: Order, me: Who) => o.holder_id === me.account_id || o.holder_name === me.name

const since = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000))
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`
}

export function yourPart(o: Order, me: Who): { text: string; tone: 'accent' | 'success' | 'warning' | 'muted'; icon: IconName } {
  const stage = statusLabel(at(o)).toLowerCase()
  if (o.standing === 'done') return { text: o.delivered_at ? 'Finished and sent' : 'Finished', tone: 'muted', icon: 'checkmark-done-outline' }
  if (isMine(o, me)) {
    if (isWaitCode(o.status)) return { text: o.status === 'doc_req' ? 'Getting the documents' : 'Stopped by you', tone: 'warning', icon: 'pause-circle-outline' }
    const step = o.stages.find((s) => s.stage === at(o))
    if (step?.working_since) return { text: `Working ${since(step.working_since)}`, tone: 'success', icon: 'timer-outline' }
    return { text: 'At my stage', tone: 'accent', icon: 'flag-outline' }
  }
  return { text: o.holder_name ? `View only · with ${o.holder_name} at ${stage}` : `View only · nobody yet at ${stage}`, tone: 'muted', icon: 'eye-outline' }
}

export function OrderCard({ order, onReassign, me }: { order: Order; onReassign?: (o: Order) => void; me?: Who | null }) {
  const { c, shadow, dark } = useTheme()
  const d = due(order)
  const part = me ? yourPart(order, me) : null
  const partColor = part ? (part.tone === 'muted' ? c.textMuted : part.tone === 'accent' ? c.accent : part.tone === 'success' ? c.success : c.warning) : c.textMuted
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`Order ${order.number}, ${order.client_file_number ?? ''}, ${statusLabel(order.status)}, ${d.text}`}
      onPress={() => router.push(`/orders/${order.id}`)}
      scaleTo={0.985} style={[{ backgroundColor: c.surface, borderRadius: radius.card, borderWidth: dark ? 1 : 0, borderColor: c.border, padding: layout.cardPad, gap: 2 }, shadow.card]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <Text v="headline" numberOfLines={1} style={{ flexShrink: 1, fontVariant: ['tabular-nums'] }}>
            {order.client_file_number ?? order.property_street}
          </Text>
          {order.tier !== 'standard' ? <Pill label={order.tier === 'rush' ? 'Rush' : 'Priority'} tone="danger" /> : null}
          {order.sent_back ? <Pill label="Returned" tone="warning" /> : null}
        </View>
        <Text v="footnote" tone={d.tone === 'muted' ? 'muted' : d.tone} style={{ fontWeight: d.tone === 'muted' ? '400' : '600' }}>
          {d.text}
        </Text>
      </View>
      <Text v="subhead" tone="secondary" numberOfLines={1}>
        {order.property_street}, {order.property_city}, {order.property_state}
      </Text>
      <Text v="footnote" tone="muted" numberOfLines={1}>
        {order.client_name} · {order.county_id} County{order.charge_count ? ` · ${order.charge_count} ${order.charge_count === 1 ? 'charge' : 'charges'}` : ''}
      </Text>
      {part ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space[2] }}>
          <Icon name={part.icon} size={14} color={partColor} />
          <Text v="footnote" numberOfLines={1} style={{ color: partColor, fontWeight: part.tone === 'muted' ? '400' : '600', flexShrink: 1 }}>
            {part.text}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space[4], marginTop: space[4] }}>
        <View style={{ flex: 1 }}>
          <StageBar order={order} />
        </View>
        {onReassign && order.standing !== 'done' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={order.holder_name ? `Reassign ${order.number}, now with ${order.holder_name}` : `Assign ${order.number}`}
            hitSlop={6}
            onPress={() => onReassign(order)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: order.holder_name ? 3 : space[3], paddingRight: space[3], height: 30, borderRadius: radius.pill, backgroundColor: pressed ? c.surfacePressed : c.surfaceMuted })}
          >
            {order.holder_name ? <Avatar name={order.holder_name} size={24} /> : null}
            <Text v="footnote" tone={order.holder_name ? undefined : 'warning'} style={{ fontWeight: '600' }}>
              {order.holder_name ? 'Reassign' : 'Assign'}
            </Text>
            <Icon name="swap-horizontal" size={14} color={c.textSecondary} />
          </Pressable>
        ) : order.holder_name ? (
          <Avatar name={order.holder_name} size={24} />
        ) : order.standing !== 'done' ? (
          <Text v="footnote" tone="warning" style={{ fontWeight: '600' }}>
            Unassigned
          </Text>
        ) : null}
      </View>
    </Press>
  )
}

export function OrderRow({ order, last, sub }: { order: Order; last?: boolean; sub?: string }) {
  const d = due(order)
  const current = at(order)
  return (
    <ListRow
      title={order.client_file_number ?? order.number}
      subtitle={sub ?? `${order.county_id}, ${order.property_state} · ${order.client_name}`}
      leading={<StageMark status={current} hold={isWaitCode(order.status)} />}
      trailing={
        <Text v="footnote" tone={d.tone === 'muted' ? 'muted' : d.tone} style={{ fontWeight: d.tone === 'muted' ? '400' : '600' }}>
          {d.text}
        </Text>
      }
      onPress={() => router.push(`/orders/${order.id}`)}
      last={last}
    />
  )
}

function StageMark({ status, hold }: { status: string; hold: boolean }) {
  const { c } = useTheme()
  const tone = c.stage[toneOfStatus(status)]
  return (
    <View style={{ width: 36, height: 36, borderRadius: radius.control, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
      <Text v="caption" style={{ fontWeight: '600', color: c.textSecondary, fontSize: 11 }}>
        {statusShort(status)}
      </Text>
      <View style={{ position: 'absolute', top: 4, right: 4, width: 6, height: 6, borderRadius: radius.dot, backgroundColor: hold ? c.warning : tone.solid }} />
    </View>
  )
}
