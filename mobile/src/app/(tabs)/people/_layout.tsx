import { Stack } from 'expo-router'
import { pillStack } from '@/ui/kit'

export default function PeopleStack() {
  return (
    <Stack screenOptions={pillStack}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: '' }} />
    </Stack>
  )
}
