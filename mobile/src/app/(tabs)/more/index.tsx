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
                trailing={i.route ? undefined : <Text v="footnote" tone="muted">On the web</Text>}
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
        <ListRow title={API_URL ? 'Office server' : 'Demo data'} subtitle={API_URL || 'Sample people and orders'} leading={<IconTile name="server-outline" />} last />
      </Card>
      <Card flush style={{ marginTop: 28 }}>
        <ListRow
          title="Sign out"
          danger
          leading={<IconTile name="log-out-outline" tone={c.dangerText} />}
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
