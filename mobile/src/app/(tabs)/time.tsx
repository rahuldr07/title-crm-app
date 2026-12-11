import * as Haptics from 'expo-haptics'
import * as Location from 'expo-location'
import { useState } from 'react'
import { Alert, View } from 'react-native'
import { useBalances, usePunch, useToday } from '@/data/hooks'
import type { WorkLocation } from '@/data/types'
import { space, useTheme } from '@/theme'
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
    <Screen title="My time" refreshing={today.isRefetching} onRefresh={() => void (today.refetch(), balances.refetch())}>
      {today.isPending ? (
        <Loading />
      ) : !t ? (
        <Failed error={today.error} onRetry={() => void today.refetch()} />
      ) : (
        <>
          <Card style={{ gap: space[4], alignItems: 'stretch' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.on_the_clock ? c.success : c.borderStrong }} />
              <Text v="headline" style={{ flex: 1 }}>
                {DAY_LABEL[t.day.status]}
              </Text>
            </View>
            {t.day.shift_name ? (
              <Text v="footnote" tone="muted" style={{ marginTop: -space[3] }}>
                {t.day.shift_name}
              </Text>
            ) : null}
            <Text v="largeTitle" style={{ fontVariant: ['tabular-nums'] }}>
              {hm(t.day.worked_minutes)}
            </Text>
            <Text v="subhead" tone="secondary">
              {t.day.first_in ? `In at ${clock(t.day.first_in)}` : 'Not punched in yet'}
              {t.day.last_out ? ` · Out at ${clock(t.day.last_out)}` : ''}
              {t.day.late_minutes > 0 ? ` · ${t.day.late_minutes} min late` : ''}
            </Text>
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
            <Button
              label={t.on_the_clock ? 'Punch out' : 'Punch in'}
              icon={t.on_the_clock ? 'log-out-outline' : 'log-in-outline'}
              variant={t.on_the_clock ? 'secondary' : 'primary'}
              busy={locating || punch.isPending}
              onPress={() => void press()}
            />
            <Text v="footnote" tone="muted">
              Your location is sent with each punch when you allow it.
            </Text>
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
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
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
