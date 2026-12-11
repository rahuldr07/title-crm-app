import { Ionicons } from '@expo/vector-icons'
import { Tabs } from 'expo-router'
import { Platform } from 'react-native'
import { isLead, SHOW } from '@/auth/access'
import { useSession } from '@/auth/session'
import { useTheme } from '@/theme'

export default function TabsLayout() {
  const { has } = useSession()
  const { c } = useTheme()
  const lead = isLead(has)
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.tabIconActive,
        tabBarInactiveTintColor: c.tabIcon,
        tabBarStyle: { backgroundColor: c.tabBar, borderTopColor: c.border, ...(Platform.OS === 'web' ? { height: 64, paddingTop: 6, paddingBottom: 8 } : null) },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{ title: lead ? 'Overview' : 'My work', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'home' : 'home-outline'} size={24} color={color as string} /> }}
      />
      <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'documents' : 'documents-outline'} size={24} color={color as string} /> }} />
      <Tabs.Screen
        name="time"
        options={{ title: 'My time', href: SHOW['/me/time']?.(has) ? undefined : null, tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'time' : 'time-outline'} size={24} color={color as string} /> }}
      />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'grid' : 'grid-outline'} size={24} color={color as string} /> }} />
    </Tabs>
  )
}
