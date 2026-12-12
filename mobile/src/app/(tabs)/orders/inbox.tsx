import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, Share, View } from 'react-native'
import { useDraftCount, useDrafts, useIntakeAddress } from '@/data/hooks'
import type { DraftStatus } from '@/data/types'
import { layout, space, useTheme } from '@/theme'
import { ago } from '@/ui/format'
import { chipOf, placeOf, queueOf } from '@/ui/intake'
import { Card, EmptyState, Failed, Icon, Loading, Pill, Screen, Segmented, Text } from '@/ui/kit'

type View3 = 'waiting' | Extract<DraftStatus, 'created' | 'dismissed'>

const EMPTY: Record<View3, [string, string]> = {
  waiting: ['No emails waiting', 'Each email forwarded to the address above becomes a draft here, and nothing becomes an order until a person presses Create order.'],
  created: ['Nothing created yet', 'Emails that became orders show here.'],
  dismissed: ['Nothing dismissed', 'Emails marked as not an order show here, and you can bring them back.'],
}

export default function Inbox() {
  const { c } = useTheme()
  const [tab, setTab] = useState<View3>('waiting')
  const address = useIntakeAddress()
  const count = useDraftCount()
  const list = useDrafts(tab)
  const rows = tab === 'waiting' ? queueOf(list.data ?? []) : [...(list.data ?? [])].sort((a, b) => b.message.received_at.localeCompare(a.message.received_at))
  const addr = address.data?.address
  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void (list.refetch(), count.refetch())}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="mail-open-outline" size={20} color={c.accent} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
            Forward order emails to
          </Text>
          <Text v="callout" numberOfLines={1} selectable style={{ fontWeight: '600' }}>
            {addr ?? (address.isPending ? 'Loading…' : 'No address set up yet')}
          </Text>
        </View>
        {addr ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Share the address" hitSlop={8} onPress={() => void Share.share({ message: addr })}>
            <Icon name="share-outline" size={22} color={c.accent} />
          </Pressable>
        ) : null}
      </Card>
      <View style={{ marginTop: space[4], marginBottom: space[2] }}>
        <Segmented
          options={[
            ['waiting', count.data ? `Waiting · ${count.data}` : 'Waiting'],
            ['created', 'Created'],
            ['dismissed', 'Dismissed'],
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {list.isPending ? (
        <Loading />
      ) : list.error ? (
        <Failed error={list.error} onRetry={() => void list.refetch()} />
      ) : !rows.length ? (
        <EmptyState icon="mail-outline" title={EMPTY[tab][0]} text={EMPTY[tab][1]} />
      ) : (
        <View style={{ gap: layout.cardGap, marginTop: space[2] }}>
          {rows.map((d) => {
            const chip = chipOf(d)
            return (
              <Pressable key={d.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/orders/draft', params: { id: d.id } })} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }] })}>
                <Card style={{ gap: space[2] }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                    <Text v="footnote" tone="secondary" numberOfLines={1} style={{ flex: 1, fontWeight: '500' }}>
                      {d.message.from_name ?? d.message.from_address}
                    </Text>
                    <Text v="footnote" tone="muted">
                      {ago(d.message.received_at)}
                    </Text>
                  </View>
                  <Text v="headline" numberOfLines={2}>
                    {d.message.subject}
                  </Text>
                  {placeOf(d) ? (
                    <Text v="subhead" tone="secondary" numberOfLines={1}>
                      {placeOf(d)}
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2], alignItems: 'center' }}>
                    <Pill label={chip.text} tone={chip.tone} dot />
                    {d.tier === 'rush' ? <Pill label="Rush" tone="danger" /> : d.tier === 'priority' ? <Pill label="Priority" tone="warning" /> : null}
                    {d.message.attachments.length ? (
                      <Text v="footnote" tone="muted">
                        {d.message.attachments.length} {d.message.attachments.length === 1 ? 'file' : 'files'}
                      </Text>
                    ) : null}
                  </View>
                </Card>
              </Pressable>
            )
          })}
        </View>
      )}
    </Screen>
  )
}
