import { Stack } from 'expo-router'
import { useTheme } from '@/theme'

export default function PeopleStack() {
  const { c } = useTheme()
  return (
    <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: c.background }, headerTintColor: c.primary, headerTitleStyle: { color: c.text } }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: '', headerBackTitle: 'People' }} />
    </Stack>
  )
}
