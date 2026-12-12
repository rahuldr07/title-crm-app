import { Stack } from 'expo-router'
import { fonts, useTheme } from '@/theme'

export default function MoreStack() {
  const { c } = useTheme()
  return (
    <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: c.background }, headerTintColor: c.text, headerTitleStyle: { color: c.text, fontFamily: fonts.semibold, fontSize: 17 }, headerBackTitleStyle: { fontFamily: fonts.regular }, headerBackTitle: 'More' }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="pay" options={{ title: 'My pay' }} />
      <Stack.Screen name="sign-ins" options={{ title: 'Sign-in activity' }} />
      <Stack.Screen name="appearance" options={{ title: 'Appearance' }} />
      <Stack.Screen name="soon" options={{ title: '' }} />
    </Stack>
  )
}
