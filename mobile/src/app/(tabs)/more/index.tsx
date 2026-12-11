import { router } from 'expo-router'
import { Alert, View } from 'react-native'
import { moreFor, roleKind, ROLE_TITLE } from '@/auth/access'
import { useSession } from '@/auth/session'
import { API_URL } from '@/data/server'
import { PALETTES, space, useTheme } from '@/theme'
import { Avatar, Card, IconTile, ListRow, Screen, SectionHeader, Text } from '@/ui/kit'

export default function More() {
  const { c, choice } = useTheme()
  const { me, has, signOut } = useSession()
  const groups = moreFor(has)
  return (
    <Screen title="More">
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Avatar name={me?.name ?? '?'} size={44} />
        <View style={{ flex: 1 }}>
          <Text v="headline">{me?.name ?? 'Signed in'}</Text>
          <Text v="footnote" tone="muted">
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
                subtitle={i.route ? undefined : 'On the web for now'}
                leading={<IconTile name={i.icon} />}
                chevron
                onPress={() => (i.route ? router.push(i.route as '/more/pay') : router.push({ pathname: '/more/soon', params: { name: i.label } }))}
                last={n === a.length - 1}
              />
            ))}
          </Card>
        </View>
      ))}
      <SectionHeader label="App" />
      <Card flush>
        <ListRow title="Appearance" subtitle={choice === 'system' ? 'Match my phone' : PALETTES[choice].label} leading={<IconTile name="color-palette-outline" />} chevron onPress={() => router.push('/more/appearance')} />
        <ListRow title={API_URL ? 'Connected to the office server' : 'Demo data'} subtitle={API_URL || 'Set EXPO_PUBLIC_API_URL to use real data.'} leading={<IconTile name="server-outline" />} />
        <ListRow
          title="Sign out"
          leading={<IconTile name="log-out-outline" tone={c.danger} />}
          onPress={() =>
            Alert.alert('Sign out?', undefined, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
            ])
          }
          last
        />
      </Card>
    </Screen>
  )
}
