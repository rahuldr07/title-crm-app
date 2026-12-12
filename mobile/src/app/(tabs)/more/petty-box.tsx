import { Image } from 'expo-image'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSession } from '@/auth/session'
import { usePettyBoxes, usePettyLedger } from '@/data/hooks'
import { receiptKey, useReceipts } from '@/data/receipts'
import type { LedgerRow } from '@/data/types'
import { radius, space, useTheme } from '@/theme'
import { day, inr } from '@/ui/format'
import { Button, Card, EmptyState, Failed, Icon, Loading, Screen, SectionHeader, Sheet, Text } from '@/ui/kit'
import { EntrySheet } from '@/ui/petty'

export default function PettyBox() {
  const { c } = useTheme()
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>()
  const q = usePettyLedger(id)
  const { has } = useSession()
  const box = usePettyBoxes().data?.find((b) => b.id === id)
  const photos = useReceipts()
  const [adding, setAdding] = useState(false)
  const [viewing, setViewing] = useState<string | null>(null)
  const canAdd = has('petty_cash.record') && !!box && !box.retired
  const add = canAdd ? <Button label="Add a cash entry" icon="add" onPress={() => setAdding(true)} /> : null
  const groups = new Map<string, LedgerRow[]>()
  for (const r of q.data ?? []) groups.set(r.occurred_on, [...(groups.get(r.occurred_on) ?? []), r])
  const out = (q.data ?? []).filter((r) => r.kind === 'debit').reduce((n, r) => n + Number(r.amount), 0)
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Stack.Screen options={{ title: name ?? 'Cash book' }} />
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data?.length ? (
        <View style={{ gap: space[4] }}>
          <EmptyState icon="cash-outline" title="Nothing spent yet" text="Each payment from this box shows here." />
          {add}
        </View>
      ) : (
        <View style={{ gap: space[4] }}>
          <Card style={{ flexDirection: 'row', gap: space[4] }}>
            <View style={{ flex: 1 }}>
              <Text v="footnote" tone="secondary">
                Spent in this list
              </Text>
              <Text v="figureSmall">{inr(out)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text v="footnote" tone="secondary">
                Left in the box
              </Text>
              <Text v="figureSmall">{inr(q.data[0]!.balance_after)}</Text>
            </View>
          </Card>
          {add}
          {[...groups.entries()].map(([d, rows]) => (
            <View key={d}>
              <SectionHeader label={day(d)} />
              <Card flush>
                {rows.map((r, i) => {
                  const photo = photos.get(receiptKey(id, r.voucher))
                  return (
                  <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingLeft: space[4] }}>
                    {photo ? (
                      <Pressable accessibilityRole="button" accessibilityLabel={`See the receipt for ${r.what}`} onPress={() => setViewing(photo)}>
                        <Image source={{ uri: photo }} style={{ width: 32, height: 32, borderRadius: 8 }} contentFit="cover" />
                      </Pressable>
                    ) : (
                      <Icon name={r.kind === 'credit' ? 'arrow-down-circle' : 'arrow-up-circle-outline'} size={24} color={r.kind === 'credit' ? c.success : c.textMuted} />
                    )}
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 12, paddingRight: space[4], borderBottomWidth: i === rows.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text v="body" style={{ fontWeight: '500' }} numberOfLines={1}>
                          {r.what}
                        </Text>
                        <Text v="footnote" tone={r.receipt ? 'muted' : 'danger'} numberOfLines={1}>
                          {[`No. ${r.voucher}`, r.party, r.receipt ? null : 'No receipt'].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <Text v="subhead" tone={r.kind === 'credit' ? 'success' : undefined} style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                        {r.kind === 'credit' ? '+' : '−'}
                        {inr(r.amount)}
                      </Text>
                    </View>
                  </View>
                  )
                })}
              </Card>
            </View>
          ))}
        </View>
      )}
      {box ? <EntrySheet box={box} open={adding} onClose={() => setAdding(false)} /> : null}
      <Sheet open={!!viewing} onClose={() => setViewing(null)} title="Receipt">
        {viewing ? <Image source={{ uri: viewing }} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: radius.card }} contentFit="contain" accessibilityLabel="Receipt photo" /> : null}
      </Sheet>
    </Screen>
  )
}
