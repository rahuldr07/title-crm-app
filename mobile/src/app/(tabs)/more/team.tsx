import { router } from 'expo-router'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Alert, Pressable, View } from 'react-native'
import { useSession } from '@/auth/session'
import { useExceptions, useReplaceToday, useWaiting } from '@/data/hooks'
import type { ExceptionStage } from '@/data/types'
import { space, useTheme } from '@/theme'
import { AssignSheet, stageName, type AssignTarget } from '@/ui/assign'
import { due } from '@/ui/format'
import { Banner, Button, Card, EmptyState, Failed, Icon, Loading, Pill, Screen, SectionHeader, Text } from '@/ui/kit'
import { GiveOutTab, GivenTab } from '@/ui/giveout'
import { useNow } from '@/ui/now'
import { TabRow, TeamLoad, TeamNow } from '@/ui/team'

type Tab = 'now' | 'load' | 'place' | 'give' | 'given'

const dayKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function Team() {
  const { c } = useTheme()
  const { has } = useSession()
  const lead = has('assign')
  const manage = has('assign.manage')
  const [tab, setTab] = useState<Tab>('now')
  const ex = useExceptions(lead)
  const replace = useReplaceToday()
  const [target, setTarget] = useState<AssignTarget | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const waiting = ex.data?.total ?? 0
  const toGive = useWaiting(manage)
  const toGiveCount = toGive.data?.total ?? 0
  const today = dayKey(useNow())
  const refresh = async () => {
    setBusy(true)
    await Promise.all(['desk', 'load-today', 'exceptions', 'capacity', 'waiting', 'given'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
    setBusy(false)
  }
  const giveOut = () =>
    Alert.alert('Give out today’s work again?', 'Today’s arrivals are placed again from the start, with the rules as they stand now. Work someone has started stays with them.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Give it out',
        onPress: () =>
          replace.mutate(undefined, {
            onSuccess: (r) => setDone(`Today’s work given out again. ${r.placed} placed, ${r.replaced} moved, ${r.kept} kept.`),
            onError: (e) => Alert.alert('Not done', e.message),
          }),
      },
    ])
  const open = (s: ExceptionStage) => setTarget({ orderId: s.order_id, stage: s.stage, number: s.number, holderId: null, holderName: null })
  return (
    <Screen refreshing={busy} onRefresh={() => void refresh()}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Text v="footnote" tone="secondary" style={{ flex: 1 }}>
          Who has what today, from the orders as they stand. It refreshes every minute.
        </Text>
        {manage ? (
          <Pressable accessibilityLabel="More" hitSlop={8} onPress={giveOut} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="ellipsis-horizontal" size={18} color={c.text} />
          </Pressable>
        ) : null}
      </View>
      {lead ? (
        <View style={{ marginTop: space[3] }}>
          <TabRow
            tabs={[
              ['now', 'Now'],
              ['load', 'Today’s load'],
              ['place', 'Nobody on it', waiting],
              ...(manage ? ([['give', 'To give out', toGiveCount]] as [Tab, string, number][]) : []),
              ['given', 'Given out'],
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>
      ) : null}
      {done ? (
        <View style={{ marginTop: space[3] }}>
          <Banner tone="success" icon="checkmark-circle-outline" text={done} onPress={() => setDone(null)} />
        </View>
      ) : null}
      {tab === 'now' || !lead ? (
        <TeamNow lead={lead} />
      ) : tab === 'load' ? (
        <TeamLoad />
      ) : tab === 'give' && manage ? (
        <GiveOutTab onDone={setDone} />
      ) : tab === 'given' ? (
        <GivenTab today={today} nobody={waiting} toGive={manage ? toGiveCount : 0} onTab={setTab} />
      ) : ex.isPending ? (
        <Loading />
      ) : ex.error ? (
        <Failed error={ex.error} onRetry={() => void ex.refetch()} />
      ) : !ex.data?.groups.length ? (
        <EmptyState icon="checkmark-done-outline" title="Everyone has work" text="Every open order has someone on it. New orders are given out as they come in." />
      ) : (
        <View style={{ marginTop: space[4] }}>
          <Text v="footnote" tone="secondary">
            {`${waiting} ${waiting === 1 ? 'order can' : 'orders can'} start now with nobody on ${waiting === 1 ? 'it' : 'them'}, the most urgent at the top.`}
          </Text>
          {ex.data.ready === 0 ? (
            <View style={{ marginTop: space[3] }}>
              <Banner tone="warning" icon="alert-circle-outline" text="Nobody with room is in right now. Orders wait until someone has room or you give them out by hand." />
            </View>
          ) : null}
          {ex.data.groups.map((g) => (
            <View key={g.cause}>
              <SectionHeader label={`${g.title} · ${g.count}`} />
              <Card flush>
                <View style={{ paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: 1, borderColor: c.border }}>
                  <Text v="footnote" tone="secondary">
                    {g.advice}
                  </Text>
                </View>
                {g.stages.map((s, i, a) => {
                  const d = due(s)
                  return (
                    <Pressable
                      key={`${s.order_id}-${s.stage}`}
                      onPress={() => router.push(`/orders/${s.order_id}`)}
                      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: i === a.length - 1 ? 0 : 1, borderColor: c.border, backgroundColor: pressed ? c.surfaceMuted : 'transparent' })}
                    >
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text v="callout" style={{ fontWeight: '600', color: c.accent }} numberOfLines={1}>
                          {s.number}
                        </Text>
                        <Text v="footnote" tone="secondary" numberOfLines={1}>
                          {`${stageName(s.stage)} · ${s.detail}`}
                        </Text>
                        <Pill label={d.text} tone={d.tone === 'muted' ? 'neutral' : d.tone} dot />
                      </View>
                      {manage ? <Button label="Give it to" size="sm" variant="secondary" onPress={() => open(s)} /> : null}
                    </Pressable>
                  )
                })}
              </Card>
            </View>
          ))}
        </View>
      )}
      <AssignSheet target={target} onClose={() => setTarget(null)} onDone={(name) => setDone(`Given to ${name}.`)} />
    </Screen>
  )
}
