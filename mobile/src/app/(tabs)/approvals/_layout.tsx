import { Stack } from 'expo-router'
import { glide } from '@/ui/kit'

export default function ApprovalsStack() {
  return (
    <Stack screenOptions={glide}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
    </Stack>
  )
}
