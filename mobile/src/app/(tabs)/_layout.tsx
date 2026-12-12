import { Ionicons } from '@expo/vector-icons'
import { Tabs } from 'expo-router'
import { Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { canApprove, HOME_LABEL, PEOPLE_LABEL, roleKind, TABS, type TabName } from '@/auth/access'
import { useSession } from '@/auth/session'
import { useApprovals } from '@/data/hooks'
import { layout, radius, space, useTheme } from '@/theme'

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
  const kind = roleKind(has)
  const shown = TABS[kind]
  const approvals = useApprovals(shown.includes('approvals') ? canApprove(has) : { leave: false, attendance: false })
  const waiting = approvals.items.length
  const title: Record<TabName, string> = { home: HOME_LABEL[kind], orders: 'Orders', people: PEOPLE_LABEL[kind], approvals: 'Approvals', time: 'My time', more: 'More' }
  const screen = (name: TabName) => <Tabs.Screen key={name} name={name} options={{ title: title[name], href: shown.includes(name) ? undefined : null }} />
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <PillTabs routes={p.state.routes.map((r) => r.name)} index={p.state.index} shown={shown} title={title} dot={waiting > 0} onPress={(name) => { const r = p.state.routes.find((x) => x.name === name); if (r) p.navigateToTab(r.key) }} />}>
      {(['home', 'orders', 'people', 'approvals', 'time', 'more'] as const).map(screen)}
    </Tabs>
  )
}

function PillTabs({ routes, index, shown, title, dot, onPress }: { routes: string[]; index: number; shown: readonly TabName[]; title: Record<TabName, string>; dot: boolean; onPress: (name: string) => void }) {
  const { c, dark } = useTheme()
  const insets = useSafeAreaInsets()
  const active = routes[index]
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: c.background, paddingTop: space[2], paddingHorizontal: layout.gutter, paddingBottom: Math.max(insets.bottom, 12) + 4 }}>
      <View style={{ height: 68, borderRadius: radius.pill, backgroundColor: c.tabBar, flexDirection: 'row', alignItems: 'center', padding: 6, gap: 4, boxShadow: dark ? '0px 10px 30px rgba(0,0,0,0.55)' : '0px 8px 28px rgba(20,20,18,0.14), 0px 0px 0px 0.5px rgba(20,20,18,0.08)' }}>
        {shown.map((name) => {
          const on = active === name
          return (
            <Pressable
              key={name}
              accessibilityRole="tab"
              accessibilityLabel={title[name]}
              accessibilityState={{ selected: on }}
              onPress={() => onPress(name)}
              style={{ flex: on ? 1.5 : 1, height: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.background : 'transparent', borderWidth: on ? 1 : 0, borderColor: c.border }}
            >
              <View>
                <Ionicons name={ICON[name][on ? 0 : 1]} size={24} color={on ? c.tabIconActive : c.tabIcon} />
                {name === 'approvals' && dot ? <View style={{ position: 'absolute', top: -3, right: -5, width: 9, height: 9, borderRadius: radius.dot, backgroundColor: c.accent }} /> : null}
              </View>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}
