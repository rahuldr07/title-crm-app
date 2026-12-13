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
import { Card, EmptyState, Failed, FilterChip, Icon, ListRow, Loading, PillHeader, SearchBar, Sheet, TAB_CLEARANCE, Text, Txt } from '@/ui/kit'
import { at, OrderCard } from '@/ui/orders'

const LEAD_VIEWS: [OrderView, string][] = [
  ['open', 'Open'],
  ['late', 'Late'],
  ['due_soon', 'Due soon'],
  ['nobody', 'Unassigned'],
  ['waiting', 'On hold'],
  ['to_check', 'To check'],
  ['delivered', 'Sent'],
]

const staffViews = (checker: boolean): [OrderView, string][] => [checker ? ['to_check', 'To check'] : ['mine_now', 'Mine now'], ['coming', 'Coming to me'], ['waiting', 'Waiting'], ['finished', 'Finished']]

type Sort = 'due' | 'newest' | 'stage' | 'client'

const SORTS: [Sort, string][] = [
  ['due', 'Due first'],
  ['newest', 'Newest'],
  ['stage', 'Stage'],
  ['client', 'Client'],
]

const sorters: Record<Sort, (a: Order, b: Order) => number> = {
  due: (a, b) => a.due_at.localeCompare(b.due_at),
  newest: (a, b) => b.received_at.localeCompare(a.received_at),
  stage: (a, b) => STAGES.indexOf(at(a) as Stage) - STAGES.indexOf(at(b) as Stage) || a.due_at.localeCompare(b.due_at),
  client: (a, b) => a.client_name.localeCompare(b.client_name) || a.due_at.localeCompare(b.due_at),
}

export default function Orders() {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const { has, me } = useSession()
  const lead = isLead(has)
  const checker = !lead && !!me?.capabilities.includes('quality.view')
  const [target, setTarget] = useState<AssignTarget | null>(null)
  const reassign = has('assign') ? (o: Order) => setTarget({ orderId: o.id, stage: at(o) as Stage, number: o.number, holderId: o.holder_id ?? null, holderName: o.holder_name ?? null }) : undefined
  const views = lead ? LEAD_VIEWS : staffViews(checker)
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
  const [sort, setSort] = useState<Sort>('due')
  const [sorting, setSorting] = useState(false)
  const rows = list.data ? [...list.data.rows].sort(sorters[sort]) : []
  const shown = views.filter(([k]) => lead || k !== 'waiting' || view === k || !!counts?.view[k])
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <PillHeader title="Orders" icon="file-tray-full-outline" sub={list.data ? `${list.data.total} in this view` : undefined} status={counts?.view.late ? `${counts.view.late} late` : undefined} menu right={has('intake.view') ? <InboxButton /> : undefined} />
      <View style={{ paddingHorizontal: layout.gutter, gap: space[3] }}>
        <SearchBar value={text} onChange={setText} placeholder="Order number, name, address, county" />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space[2], paddingHorizontal: layout.gutter, paddingVertical: space[3] }}>
        {shown.map(([k, label]) => (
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
          data={rows}
          keyExtractor={(o) => o.id}
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: layout.gutter, paddingBottom: layout.cardGap }}>
              <OrderCard order={item} onReassign={reassign} me={lead ? undefined : me} />
            </View>
          )}
          ListHeaderComponent={
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: layout.gutter, paddingBottom: space[2] }}>
              <Text v="footnote" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
                {lead ? `${list.data.total} in this view` : view === 'coming' ? 'On their way to you. You can read them.' : 'You can work the ones at your stage and read the rest.'}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Sort, now ${SORTS.find(([k]) => k === sort)![1]}`} hitSlop={8} onPress={() => setSorting(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name="swap-vertical" size={14} color={c.textSecondary} />
                <Text v="footnote" tone="secondary" style={{ fontWeight: '600' }}>
                  {SORTS.find(([k]) => k === sort)![1]}
                </Text>
              </Pressable>
            </View>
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
      <Sheet open={sorting} onClose={() => setSorting(false)} title="Sort orders">
        <Card flush>
          {SORTS.map(([k, label], i) => (
            <ListRow key={k} compact title={label} trailing={sort === k ? <Icon name="checkmark" color={c.accent} /> : undefined} onPress={() => (setSort(k), setSorting(false))} last={i === SORTS.length - 1} />
          ))}
        </Card>
      </Sheet>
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
