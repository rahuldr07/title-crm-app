import { router } from 'expo-router'
import { Alert, Switch, View } from 'react-native'
import { moreFor, roleKind, ROLE_TITLE } from '@/auth/access'
import { useLock } from '@/auth/lock'
import { useSession } from '@/auth/session'
import { API_URL } from '@/data/server'
import { PALETTES, space, useTheme } from '@/theme'
import { feel, setVibration, useVibration } from '@/ui/haptics'
import { Avatar, Card, IconTile, ListRow, Screen, SectionHeader, Text } from '@/ui/kit'

export default function More() {
  const { c, choice } = useTheme()
  const { me, has, signOut } = useSession()
  const groups = moreFor(has)
  const lock = useLock()
  const canLock = lock.kind !== 'none'
  const flip = () => (lock.enabled ? lock.turnOff() : void lock.turnOn())
  const buzz = useVibration()
  return (
    <Screen title="More" icon="ellipsis-horizontal">
      <Card hero style={{ flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
        <Avatar name={me?.name ?? '?'} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text v="title">{me?.name ?? 'Signed in'}</Text>
          <Text v="subhead" tone="secondary">
            {ROLE_TITLE[roleKind(has)]} · {me?.company_name}
          </Text>
        </View>
      </Card>
      {groups.map((g) => (
        <View key={g.group}>
          <SectionHeader label={g.group} />
          <Card flush>
            {g.items.map((i, n, a) => (
              <ListRow
                key={i.to}
                title={i.label}
                leading={<IconTile name={i.icon} />}
                chevron
                onPress={() => router.push(i.route as '/more/pay')}
                last={n === a.length - 1}
              />
            ))}
          </Card>
        </View>
      ))}
      <SectionHeader label="App" />
      <Card flush>
        <ListRow title="Appearance" subtitle={choice === 'system' ? 'Match my phone' : PALETTES[choice].label} leading={<IconTile name="color-palette-outline" />} chevron onPress={() => router.push('/more/appearance')} />
        <ListRow title="Two-step sign-in" subtitle="Authenticator app and recovery codes" leading={<IconTile name="shield-checkmark-outline" />} chevron onPress={() => router.push('/more/two-step')} />
        <ListRow
          title="App lock"
          subtitle={canLock ? (lock.enabled ? `Opens with ${lock.label}` : `Off. Turn on to open with ${lock.label}`) : 'Not set up on this phone'}
          leading={<IconTile name={lock.kind === 'finger' ? 'finger-print-outline' : lock.kind === 'face' ? 'scan-outline' : 'lock-closed-outline'} />}
          trailing={<Switch value={lock.enabled} onValueChange={flip} disabled={!canLock} trackColor={{ true: c.accent, false: c.border }} accessibilityLabel="App lock" />}
          onPress={canLock ? flip : undefined}
        />
        <ListRow
          title="Vibration"
          subtitle={buzz ? 'On for picks, saves and errors' : 'Off'}
          leading={<IconTile name="phone-portrait-outline" />}
          trailing={<Switch value={buzz} onValueChange={setVibration} trackColor={{ true: c.accent, false: c.border }} accessibilityLabel="Vibration" />}
          onPress={() => setVibration(!buzz)}
        />
        <ListRow title={API_URL ? 'Office server' : 'Demo data'} subtitle={API_URL || 'Sample people and orders'} leading={<IconTile name="server-outline" />} last />
      </Card>
      <Card flush style={{ marginTop: 28 }}>
        <ListRow
          title="Sign out"
          danger
          leading={<IconTile name="log-out-outline" tone={c.dangerText} />}
          onPress={() =>
            (feel('careful'), Alert.alert('Sign out?', undefined, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
            ]))
          }
          last
        />
      </Card>
    </Screen>
  )
}
