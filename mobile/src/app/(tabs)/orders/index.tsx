import { FlashList } from '@shopify/flash-list'
import { useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { isLead } from '@/auth/access'
import { useSession } from '@/auth/session'
import { useOrders } from '@/data/hooks'
import type { OrderView } from '@/data/types'
import { layout, space, STAGES, statusLabel, toneOfStatus, useTheme } from '@/theme'
import { EmptyState, Failed, FilterChip, Loading, SearchBar, Text } from '@/ui/kit'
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
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: layout.gutter, paddingTop: space[2], gap: space[3] }}>
        <View>
          <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
            {list.data ? `${list.data.total} in this view` : ' '}
          </Text>
          <Text v="largeTitle" accessibilityRole="header">
            Orders
          </Text>
        </View>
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
              <OrderCard order={item} />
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
          contentContainerStyle={{ paddingBottom: space[16] }}
        />
      )}
    </View>
  )
}
