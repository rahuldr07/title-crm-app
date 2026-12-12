import { Ionicons } from '@expo/vector-icons'
import { Tabs } from 'expo-router'
import { Platform, StyleSheet } from 'react-native'
import { canApprove, HOME_LABEL, PEOPLE_LABEL, roleKind, TABS, type TabName } from '@/auth/access'
import { useSession } from '@/auth/session'
import { useApprovals } from '@/data/hooks'
import { fonts, useTheme } from '@/theme'

type Glyph = React.ComponentProps<typeof Ionicons>['name']

const ICON: Record<TabName, [Glyph, Glyph]> = {
  home: ['home', 'home-outline'],
  orders: ['file-tray-full', 'file-tray-full-outline'],
  people: ['people', 'people-outline'],
  approvals: ['checkmark-circle', 'checkmark-circle-outline'],
  time: ['time', 'time-outline'],
  more: ['ellipsis-horizontal-circle', 'ellipsis-horizontal-circle-outline'],
}

export default function TabsLayout() {
  const { has } = useSession()
  const { c } = useTheme()
  const kind = roleKind(has)
  const shown = TABS[kind]
  const approvals = useApprovals(shown.includes('approvals') ? canApprove(has) : { leave: false, attendance: false })
  const waiting = approvals.items.length
  const title: Record<TabName, string> = { home: HOME_LABEL[kind], orders: 'Orders', people: PEOPLE_LABEL[kind], approvals: 'Approvals', time: 'My time', more: 'More' }
  const screen = (name: TabName) => (
    <Tabs.Screen
      key={name}
      name={name}
      options={{
        title: title[name],
        href: shown.includes(name) ? undefined : null,
        tabBarBadge: name === 'approvals' && waiting ? waiting : undefined,
        tabBarBadgeStyle: { backgroundColor: c.danger, color: '#FFFFFF', fontSize: 10, fontFamily: fonts.semibold, minWidth: 16, height: 16, lineHeight: 16 },
        tabBarIcon: ({ color, focused }) => <Ionicons name={ICON[name][focused ? 0 : 1]} size={23} color={color as string} />,
      }}
    />
  )
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.tabIconActive,
        tabBarInactiveTintColor: c.tabIcon,
        tabBarStyle: { backgroundColor: c.tabBar, borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth, elevation: 0, ...(Platform.OS === 'web' ? { height: 72, paddingTop: 8, paddingBottom: 12 } : null) },
        tabBarLabelStyle: { fontSize: 10, fontFamily: fonts.medium, letterSpacing: 0.1, marginTop: 2 },
      }}
    >
      {(['home', 'orders', 'people', 'approvals', 'time', 'more'] as const).map(screen)}
    </Tabs>
  )
}
