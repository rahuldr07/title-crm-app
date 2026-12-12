import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import { usePettyBoxes } from '@/data/hooks'
import { layout, space, useTheme } from '@/theme'
import { day, inr } from '@/ui/format'
import { Card, EmptyState, Failed, Icon, Loading, Meter, Pill, Screen, Text } from '@/ui/kit'

export default function Petty() {
  const { c } = useTheme()
  const q = usePettyBoxes()
  const boxes = (q.data ?? []).filter((b) => !b.retired)
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !boxes.length ? (
        <EmptyState icon="cash-outline" title="No cash boxes" text="Cash boxes show here once one is set up on the web." />
      ) : (
        <View style={{ gap: layout.cardGap }}>
          {boxes.map((b) => {
            const low = Number(b.balance) < Number(b.float_amount) * 0.4
            return (
              <Pressable key={b.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/more/petty-box', params: { id: b.id, name: b.name } })} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }] })}>
                <Card hero style={{ gap: space[4] }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
                        {b.name} · kept by {b.custodian_name}
                      </Text>
                      <Text v="display">{inr(b.balance)}</Text>
                      <Text v="footnote" tone={low ? 'warning' : 'muted'}>
                        {low ? 'Running low. ' : ''}Float is {inr(b.float_amount)}
                      </Text>
                    </View>
                    <Icon name="chevron-forward" size={17} color={c.borderStrong} />
                  </View>
                  <Meter value={Number(b.balance)} max={Number(b.float_amount)} tone={low ? c.warning : c.success} height={8} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
                    <Pill label={b.count_due ? 'Count is due' : `Counted ${b.last_counted_on ? day(b.last_counted_on) : 'never'}`} tone={b.count_due ? 'warning' : 'success'} dot />
                    {b.unvouched ? <Pill label={`${b.unvouched} without a receipt`} tone="danger" /> : null}
                    <Pill label={`Up to ${inr(b.entry_limit)} each`} tone="neutral" />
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
