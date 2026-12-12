import { Stack } from 'expo-router'
import { pillStack } from '@/ui/kit'

export default function MoreStack() {
  return (
    <Stack screenOptions={pillStack}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="pay" options={{ title: 'My pay' }} />
      <Stack.Screen name="sign-ins" options={{ title: 'Sign-in activity' }} />
      <Stack.Screen name="appearance" options={{ title: 'Appearance' }} />
      <Stack.Screen name="soon" options={{ title: '' }} />
    </Stack>
  )
}
