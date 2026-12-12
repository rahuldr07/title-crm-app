import * as Haptics from 'expo-haptics'
import * as Location from 'expo-location'
import { useState } from 'react'
import { Alert, View } from 'react-native'
import { useBalances, usePunch, useToday } from '@/data/hooks'
import type { WorkLocation } from '@/data/types'
import { layout, radius, space, useTheme } from '@/theme'
import { clock, hm, num } from '@/ui/format'
import { Button, Card, Failed, Icon, Kpi, ListRow, Loading, Screen, SectionHeader, Segmented, Text } from '@/ui/kit'

const DAY_LABEL = {
  rest: 'Rest day',
  upcoming: 'Shift not started',
  in_progress: 'On the clock',
  present: 'Present',
  absent: 'Absent',
  missing_punch: 'A punch is missing',
} as const

async function place() {
  const perm = await Location.requestForegroundPermissionsAsync()
  if (!perm.granted) return null
  const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
  return { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy ?? undefined }
}

export default function Time() {
  const { c } = useTheme()
  const today = useToday()
  const balances = useBalances()
  const punch = usePunch()
  const [where, setWhere] = useState<WorkLocation>('office')
  const [locating, setLocating] = useState(false)
  const t = today.data

  const press = async () => {
    if (!t) return
    const direction = t.on_the_clock ? 'out' : 'in'
    setLocating(true)
    let spot: Awaited<ReturnType<typeof place>> = null
    try {
      spot = await place()
    } catch {
      spot = null
    }
    setLocating(false)
    punch.mutate(
      { direction, location: where, ...spot },
      {
        onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
        onError: (e) => Alert.alert('Punch not recorded', e.message),
      },
    )
  }

  return (
    <Screen title="My time" icon="time-outline" subtitle="Punches and leave" refreshing={today.isRefetching} onRefresh={() => void (today.refetch(), balances.refetch())}>
      {today.isPending ? (
        <Loading />
      ) : !t ? (
        <Failed error={today.error} onRetry={() => void today.refetch()} />
      ) : (
        <>
          <Card hero style={{ gap: space[5] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <View style={{ width: 8, height: 8, borderRadius: radius.dot, backgroundColor: t.on_the_clock ? c.success : t.day.status === 'missing_punch' ? c.danger : c.borderStrong }} />
              <Text v="footnote" tone="secondary" style={{ fontWeight: '500', flex: 1 }}>
                {DAY_LABEL[t.day.status]}
                {t.day.shift_name ? ` · ${t.day.shift_name}` : ''}
              </Text>
            </View>
            <View style={{ gap: space[1] }}>
              <Text v="display">{hm(t.day.worked_minutes)}</Text>
              <Text v="subhead" tone="secondary">
                worked today
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: space[3] }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text v="footnote" tone="muted">In</Text>
                <Text v="figureSmall">{t.day.first_in ? clock(t.day.first_in) : '—'}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text v="footnote" tone="muted">Out</Text>
                <Text v="figureSmall">{t.day.last_out ? clock(t.day.last_out) : '—'}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text v="footnote" tone="muted">Late</Text>
                <Text v="figureSmall" tone={t.day.late_minutes > 0 ? 'warning' : undefined}>{t.day.late_minutes > 0 ? `${t.day.late_minutes}m` : '—'}</Text>
              </View>
            </View>
            {!t.on_the_clock ? (
              <Segmented<WorkLocation>
                options={[
                  ['office', 'Office'],
                  ['home', 'Home'],
                ]}
                value={where}
                onChange={setWhere}
              />
            ) : null}
            <View style={{ gap: space[3] }}>
              <Button
                label={t.on_the_clock ? 'Punch out' : 'Punch in'}
                icon={t.on_the_clock ? 'log-out-outline' : 'log-in-outline'}
                variant={t.on_the_clock ? 'secondary' : 'primary'}
                busy={locating || punch.isPending}
                onPress={() => void press()}
              />
              <Text v="footnote" tone="muted" style={{ textAlign: 'center' }}>
                Your location is sent with each punch when you allow it.
              </Text>
            </View>
          </Card>

          {t.punches.length ? (
            <>
              <SectionHeader label="Today's punches" count={t.punches.length} />
              <Card flush>
                {t.punches.map((p, i, a) => (
                  <ListRow
                    key={p.id}
                    compact
                    title={p.direction === 'in' ? 'In' : 'Out'}
                    subtitle={p.flag_reason ? 'Flagged for review' : p.located ? 'Location recorded' : 'No location'}
                    leading={<Icon name={p.direction === 'in' ? 'log-in-outline' : 'log-out-outline'} color={c.textSecondary} />}
                    trailing={<Text v="callout" style={{ fontVariant: ['tabular-nums'] }}>{clock(p.punched_at)}</Text>}
                    last={i === a.length - 1}
                  />
                ))}
              </Card>
            </>
          ) : null}

          <SectionHeader label="Leave left" />
          {balances.data ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: layout.cardGap }}>
              {balances.data.balances.map((b) => (
                <Kpi key={b.leave_type_id} label={b.name} value={num(b.left)} detail={`${num(b.taken)} taken${Number(b.pending) ? `, ${num(b.pending)} pending` : ''}`} />
              ))}
            </View>
          ) : balances.isPending ? (
            <Loading />
          ) : (
            <Failed error={balances.error} onRetry={() => void balances.refetch()} />
          )}
        </>
      )}
    </Screen>
  )
}
