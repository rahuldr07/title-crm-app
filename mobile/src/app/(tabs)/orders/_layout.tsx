import { Stack } from 'expo-router'
import { fonts, useTheme } from '@/theme'

export default function OrdersStack() {
  const { c } = useTheme()
  return (
    <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: c.background }, headerTintColor: c.text, headerTitleStyle: { color: c.text, fontFamily: fonts.semibold, fontSize: 17 }, headerBackTitleStyle: { fontFamily: fonts.regular } }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: '', headerBackTitle: 'Orders' }} />
    </Stack>
  )
}
