import { router } from 'expo-router'
import { useState } from 'react'
import { Alert, View } from 'react-native'
import { useSession } from '@/auth/session'
import { useCapacity, useExceptions, useReplaceToday } from '@/data/hooks'
import type { ExceptionStage } from '@/data/types'
import { layout, space, useTheme } from '@/theme'
import { AssignSheet, byRoom, roomOf, stageName, type AssignTarget } from '@/ui/assign'
import { due } from '@/ui/format'
import { Avatar, Banner, Button, Card, EmptyState, Failed, ListRow, Loading, Meter, Pill, Screen, SectionHeader, Segmented, Text } from '@/ui/kit'

type Tab = 'now' | 'unassigned'

export default function Team() {
  const { c } = useTheme()
  const { has } = useSession()
  const assigns = has('assign')
  const manage = has('assign.manage')
  const [tab, setTab] = useState<Tab>(assigns ? 'unassigned' : 'now')
  const cap = useCapacity()
  const ex = useExceptions(assigns)
  const replace = useReplaceToday()
  const [target, setTarget] = useState<AssignTarget | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const people = [...(cap.data?.people ?? [])].sort(byRoom)
  const load = people.reduce((n, p) => n + p.load, 0)
  const goal = people.reduce((n, p) => n + p.target, 0)
  const ready = people.filter((p) => p.available && !p.away && p.room > 0).length
  const waiting = ex.data?.total ?? 0
  const refresh = () => void (cap.refetch(), assigns ? ex.refetch() : undefined)
  const giveOut = () =>
    Alert.alert('Give out today’s work again?', 'Work nobody has started is shared out again by today’s rules. Work someone is already doing stays with them.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Give it out',
        onPress: () =>
          replace.mutate(undefined, {
            onSuccess: (r) => setDone(r.placed ? `${r.placed} ${r.placed === 1 ? 'order was' : 'orders were'} given out.${r.carried ? ` ${r.carried} still need someone.` : ''}` : 'Nothing new could be given out. Everyone with room already has work.'),
            onError: (e) => Alert.alert('Not done', e.message),
          }),
      },
    ])
  const open = (s: ExceptionStage) => setTarget({ orderId: s.order_id, stage: s.stage, number: s.number, holderId: null, holderName: null })
  return (
    <Screen refreshing={cap.isRefetching || ex.isRefetching} onRefresh={refresh}>
      <Card hero style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', gap: space[4] }}>
          <Stat label="Today’s work" value={`${load} of ${goal}`} />
          <Stat label="Have room" value={String(ready)} />
          {assigns ? <Stat label="Need someone" value={String(waiting)} tone={waiting ? c.dangerText : undefined} /> : null}
        </View>
        <Meter value={load} max={goal} tone={c.accent} height={8} />
        {manage ? <Button label="Give out today’s work again" icon="shuffle-outline" variant="secondary" size="md" busy={replace.isPending} onPress={giveOut} /> : null}
      </Card>
      {done ? (
        <View style={{ marginTop: layout.cardGap }}>
          <Banner tone="success" icon="checkmark-circle-outline" text={done} onPress={() => setDone(null)} />
        </View>
      ) : null}
      {assigns ? (
        <View style={{ marginTop: space[5] }}>
          <Segmented
            options={[
              ['unassigned', waiting ? `Need someone · ${waiting}` : 'Need someone'],
              ['now', 'Workload'],
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>
      ) : null}
      {tab === 'unassigned' ? (
        ex.isPending ? (
          <Loading />
        ) : ex.error ? (
          <Failed error={ex.error} onRetry={() => void ex.refetch()} />
        ) : !ex.data?.groups.length ? (
          <EmptyState icon="checkmark-done-outline" title="Everyone has work" text="Every open order has someone on it. New orders are given out as they come in." />
        ) : (
          ex.data.groups.map((g) => (
            <View key={g.cause}>
              <SectionHeader label={`${g.title} · ${g.count}`} />
              <Card flush>
                <View style={{ paddingHorizontal: space[4], paddingTop: space[3] }}>
                  <Text v="footnote" tone="secondary">
                    {g.advice}
                  </Text>
                </View>
                {g.stages.map((s, i, a) => {
                  const d = due(s)
                  return (
                    <ListRow
                      key={`${s.order_id}-${s.stage}`}
                      title={s.number}
                      subtitle={`${stageName(s.stage)} · ${s.detail} · ${d.text}`}
                      trailing={manage ? <Button label="Assign" size="sm" variant="secondary" onPress={() => open(s)} /> : undefined}
                      onPress={() => router.push(`/orders/${s.order_id}`)}
                      last={i === a.length - 1}
                    />
                  )
                })}
              </Card>
            </View>
          ))
        )
      ) : cap.isPending ? (
        <Loading />
      ) : cap.error ? (
        <Failed error={cap.error} onRetry={() => void cap.refetch()} />
      ) : (
        <>
          <SectionHeader label="Who has room" />
          <Card flush>
            {people.map((p, i, a) => {
              const room = roomOf(p)
              return (
                <View key={p.staff_member_id}>
                  <ListRow title={p.name} subtitle={`${p.departments.join(', ') || 'No team'} · ${p.load} of ${p.target}`} leading={<Avatar name={p.name} size={36} />} trailing={<Pill label={room.label} tone={room.tone} />} last={i === a.length - 1} />
                  <View style={{ position: 'absolute', left: space[4] + 36 + space[3], right: space[4], bottom: 6 }}>
                    <Meter value={p.load} max={p.target} tone={p.room <= 0 ? c.danger : c.success} height={3} />
                  </View>
                </View>
              )
            })}
          </Card>
        </>
      )}
      <AssignSheet target={target} onClose={() => setTarget(null)} onDone={(name) => setDone(`Given to ${name}.`)} />
    </Screen>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
        {label}
      </Text>
      <Text v="title" style={tone ? { color: tone } : undefined}>
        {value}
      </Text>
    </View>
  )
}
