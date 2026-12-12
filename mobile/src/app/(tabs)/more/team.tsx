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
import { type IconName, Banner, Button, Card, EmptyState, Failed, Icon, Loading, Pill, Screen, SectionHeader, Text } from '@/ui/kit'
import { GiveOutTab, GivenTab } from '@/ui/giveout'
import { useNow } from '@/ui/now'
import { TabRow, TeamLoad, TeamNow } from '@/ui/team'

type Tab = 'now' | 'load' | 'place' | 'give' | 'given'

const INTRO: Record<Tab, string> = {
  now: 'Who is on what right now. It refreshes every minute.',
  load: 'Each person’s work today against their daily target.',
  place: 'Orders that can start now but have nobody on them.',
  give: 'Orders made from mail wait here until you give them out.',
  given: 'Who was given what on a day, and how it got to them.',
}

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
  const tabs: [Tab, string, number?, IconName?][] = lead
    ? [
        ['now', 'Now', undefined, 'pulse-outline'],
        ['load', 'Load', undefined, 'bar-chart-outline'],
        ['place', 'Nobody on it', waiting, 'alert-circle-outline'],
        ...(manage ? ([['give', 'To give out', toGiveCount, 'paper-plane-outline']] as [Tab, string, number, IconName][]) : []),
        ['given', 'Given out', undefined, 'git-branch-outline'],
      ]
    : []
  const pick = (t: Tab) => {
    setDone(null)
    setTab(t)
  }
  return (
    <Screen refreshing={busy} onRefresh={() => void refresh()} scroll={!(lead && tab === 'give' && manage)}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <View style={{ flex: 1 }}>{lead ? <TabRow tabs={tabs} value={tab} onChange={pick} /> : null}</View>
        {manage ? (
          <Pressable accessibilityLabel="More" hitSlop={8} onPress={giveOut} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="ellipsis-horizontal" size={18} color={c.text} />
          </Pressable>
        ) : null}
      </View>
      <Text v="footnote" tone="secondary" style={{ marginTop: space[3] }}>
        {INTRO[lead ? tab : 'now']}
      </Text>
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
        <GivenTab today={today} nobody={waiting} toGive={manage ? toGiveCount : 0} onTab={pick} />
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
