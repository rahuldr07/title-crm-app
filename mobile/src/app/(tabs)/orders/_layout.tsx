import { Stack } from 'expo-router'
import { pillStack } from '@/ui/kit'

export default function OrdersStack() {
  return (
    <Stack screenOptions={pillStack}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: '' }} />
      <Stack.Screen name="inbox" options={{ title: 'Inbox' }} />
      <Stack.Screen name="draft" options={{ title: 'Email' }} />
    </Stack>
  )
}
