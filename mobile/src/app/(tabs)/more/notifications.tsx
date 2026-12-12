import { Stack } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'
import { useNotifications, useReadNotification } from '@/data/hooks'
import type { AppNotification } from '@/data/types'
import { space, useTheme } from '@/theme'
import { ago } from '@/ui/format'
import { Card, EmptyState, Failed, Icon, type IconName, Loading, Screen, StatusDot, Text } from '@/ui/kit'

const ICON: Record<AppNotification['kind'], IconName> = {
  order_breached: 'alarm-outline',
  link_check_failed: 'globe-outline',
  lead_follow_up: 'chatbubble-ellipses-outline',
  security_alert: 'shield-checkmark-outline',
}

export default function Notifications() {
  const { c } = useTheme()
  const q = useNotifications()
  const read = useReadNotification()
  const items = q.data?.items ?? []
  const unread = q.data?.unread_count ?? 0
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Stack.Screen
        options={{
          title: unread ? `Notifications · ${unread} new` : 'Notifications',
        }}
      />
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !items.length ? (
        <EmptyState icon="notifications-outline" title="All quiet" text="Late orders, county sites that go down and new sign-ins show here." />
      ) : (
        <>
          <Card flush>
            {items.map((n, i) => (
              <Pressable key={n.id} accessibilityRole="button" onPress={() => !n.read_at && read.mutate(n.id)} style={({ pressed }) => ({ backgroundColor: pressed ? c.surfacePressed : 'transparent', flexDirection: 'row', gap: space[3], paddingLeft: space[4] })}>
                <View style={{ paddingTop: 14 }}>
                  <Icon name={ICON[n.kind]} size={22} color={n.read_at ? c.textMuted : c.accent} />
                </View>
                <View style={{ flex: 1, flexDirection: 'row', gap: space[3], paddingVertical: 14, paddingRight: space[4], borderBottomWidth: i === items.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text v="body" style={{ fontWeight: n.read_at ? '400' : '600' }}>
                      {n.title}
                    </Text>
                    <Text v="footnote" tone="muted">
                      {n.body}
                    </Text>
                    <Text v="caption" tone="muted" style={{ fontWeight: '400', marginTop: 2 }}>
                      {ago(n.created_at)}
                    </Text>
                  </View>
                  {!n.read_at ? <StatusDot color={c.accent} size={9} /> : null}
                </View>
              </Pressable>
            ))}
          </Card>
          {unread ? (
            <Pressable accessibilityRole="button" onPress={() => read.mutate(undefined)} style={{ alignSelf: 'center', padding: space[4] }}>
              <Text v="subhead" tone="secondary" style={{ fontWeight: '500' }}>
                Mark all as read
              </Text>
            </Pressable>
          ) : null}
        </>
      )}
    </Screen>
  )
}
