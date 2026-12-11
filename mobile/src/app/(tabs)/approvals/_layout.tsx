import { Stack } from 'expo-router'

export default function ApprovalsStack() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ headerShown: false }} />
    </Stack>
  )
}
