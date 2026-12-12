import { Stack, useLocalSearchParams } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { usePettyLedger } from '@/data/hooks'
import type { LedgerRow } from '@/data/types'
import { space, useTheme } from '@/theme'
import { day, inr } from '@/ui/format'
import { Card, EmptyState, Failed, Icon, Loading, Screen, SectionHeader, Text } from '@/ui/kit'

export default function PettyBox() {
  const { c } = useTheme()
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>()
  const q = usePettyLedger(id)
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
        <EmptyState icon="cash-outline" title="Nothing spent yet" text="Each payment from this box shows here." />
      ) : (
        <>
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
          {[...groups.entries()].map(([d, rows]) => (
            <View key={d}>
              <SectionHeader label={day(d)} />
              <Card flush>
                {rows.map((r, i) => (
                  <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingLeft: space[4] }}>
                    <Icon name={r.kind === 'credit' ? 'arrow-down-circle' : 'arrow-up-circle-outline'} size={24} color={r.kind === 'credit' ? c.success : c.textMuted} />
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
                ))}
              </Card>
            </View>
          ))}
        </>
      )}
    </Screen>
  )
}
