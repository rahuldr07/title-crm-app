import { FlashList } from '@shopify/flash-list'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { isLead } from '@/auth/access'
import { useSession } from '@/auth/session'
import { useDraftCount, useOrders } from '@/data/hooks'
import type { Order, OrderView, Stage } from '@/data/types'
import { AssignSheet, type AssignTarget } from '@/ui/assign'
import { layout, radius, space, STAGES, statusLabel, toneOfStatus, useTheme } from '@/theme'
import { EmptyState, Failed, FilterChip, Icon, Loading, PillHeader, SearchBar, TAB_CLEARANCE, Text, Txt } from '@/ui/kit'
import { OrderCard } from '@/ui/orders'

const LEAD_VIEWS: [OrderView, string][] = [
  ['open', 'Open'],
  ['late', 'Late'],
  ['due_soon', 'Due soon'],
  ['nobody', 'Unassigned'],
  ['waiting', 'On hold'],
  ['to_check', 'To check'],
  ['delivered', 'Sent'],
]

const STAFF_VIEWS: [OrderView, string][] = [
  ['mine_now', 'Mine'],
  ['late', 'Late'],
  ['waiting', 'On hold'],
  ['finished', 'Finished'],
]

export default function Orders() {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const { has } = useSession()
  const [target, setTarget] = useState<AssignTarget | null>(null)
  const reassign = has('assign') ? (o: Order) => setTarget({ orderId: o.id, stage: (o.status === 'on_hold' ? (o.resume_status ?? 'search') : o.status) as Stage, number: o.number, holderId: o.holder_id ?? null, holderName: o.holder_name ?? null }) : undefined
  const views = isLead(has) ? LEAD_VIEWS : STAFF_VIEWS
  const asked = useLocalSearchParams<{ view?: string }>().view
  const valid = (v?: string): v is OrderView => !!v && views.some(([k]) => k === v)
  const [view, setView] = useState<OrderView>(valid(asked) ? asked : views[0]![0])
  const [seen, setSeen] = useState(asked)
  if (asked !== seen) {
    setSeen(asked)
    if (valid(asked)) setView(asked)
  }
  const [stage, setStage] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(text), 250)
    return () => clearTimeout(t)
  }, [text])
  const list = useOrders({ view, q, stage: stage ? [stage] : undefined })
  const counts = list.data?.counts
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <PillHeader title="Orders" icon="file-tray-full-outline" sub={list.data ? `${list.data.total} in this view` : undefined} status={counts?.view.late ? `${counts.view.late} late` : undefined} menu right={has('intake.view') ? <InboxButton /> : undefined} />
      <View style={{ paddingHorizontal: layout.gutter, gap: space[3] }}>
        <SearchBar value={text} onChange={setText} placeholder="Order number, name, address, county" />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space[2], paddingHorizontal: layout.gutter, paddingVertical: space[3] }}>
        {views.map(([k, label]) => (
          <FilterChip key={k} label={label} on={view === k} count={counts?.view[k]} onPress={() => setView(k)} />
        ))}
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: c.borderStrong, marginHorizontal: space[1], marginVertical: space[2] }} />
        {STAGES.map((s) => (
          <FilterChip key={s} label={statusLabel(s)} tone={toneOfStatus(s)} on={stage === s} count={counts?.stage[s]} onPress={() => setStage(stage === s ? null : s)} />
        ))}
      </ScrollView>
      {list.isPending ? (
        <Loading />
      ) : list.error ? (
        <Failed error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlashList
          data={list.data.rows}
          keyExtractor={(o) => o.id}
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: layout.gutter, paddingBottom: layout.cardGap }}>
              <OrderCard order={item} onReassign={reassign} />
            </View>
          )}
          ListHeaderComponent={
            <Text v="footnote" tone="muted" style={{ paddingHorizontal: layout.gutter, paddingBottom: space[2] }}>
              Due soonest first
            </Text>
          }
          ListEmptyComponent={
            q || stage ? (
              <EmptyState icon="search-outline" title="No orders match" text="Try another search or clear the filters." action="Clear filters" onAction={() => (setText(''), setStage(null))} />
            ) : (
              <EmptyState icon="documents-outline" title="Nothing here" text="Orders in this view will show up here." />
            )
          }
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} tintColor={c.textMuted} />}
          contentContainerStyle={{ paddingBottom: insets.bottom + TAB_CLEARANCE + space[4] }}
        />
      )}
      <AssignSheet target={target} onClose={() => setTarget(null)} />
    </View>
  )
}

function InboxButton() {
  const { c } = useTheme()
  const n = useDraftCount().data ?? 0
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={n ? `Inbox, ${n} waiting` : 'Inbox'} onPress={() => router.push('/orders/inbox')} style={({ pressed }) => ({ height: 44, paddingHorizontal: space[3], borderRadius: radius.pill, backgroundColor: pressed ? c.surfacePressed : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 6 })}>
      <Icon name="mail-outline" size={21} color={c.text} />
      <Text v="subhead" style={{ fontWeight: '600' }}>
        Inbox
      </Text>
      {n ? (
        <View style={{ minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: radius.pill, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Txt style={{ color: '#FFFFFF', fontSize: 11, lineHeight: 13, fontWeight: '600' }}>{n > 9 ? '9+' : n}</Txt>
        </View>
      ) : null}
    </Pressable>
  )
}
