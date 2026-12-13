import { Stack } from 'expo-router'
import { pillStack } from '@/ui/kit'

export default function MoreStack() {
  return (
    <Stack screenOptions={pillStack}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="pay" options={{ title: 'My pay' }} />
      <Stack.Screen name="two-step" options={{ title: 'Two-step sign-in' }} />
      <Stack.Screen name="authenticator" options={{ title: 'Authenticator app' }} />
      <Stack.Screen name="recovery-codes" options={{ title: 'Recovery codes' }} />
      <Stack.Screen name="sign-ins" options={{ title: 'Sign-in activity' }} />
      <Stack.Screen name="appearance" options={{ title: 'Appearance' }} />
      <Stack.Screen name="counties" options={{ title: 'Counties' }} />
      <Stack.Screen name="clients" options={{ title: 'Clients' }} />
      <Stack.Screen name="client" options={{ title: 'Client' }} />
      <Stack.Screen name="billing" options={{ title: 'Billing' }} />
      <Stack.Screen name="team-time" options={{ title: 'Team time' }} />
      <Stack.Screen name="payroll" options={{ title: 'Payroll' }} />
      <Stack.Screen name="hiring" options={{ title: 'Hiring' }} />
      <Stack.Screen name="team" options={{ title: 'Team' }} />
      <Stack.Screen name="petty" options={{ title: 'Petty cash' }} />
      <Stack.Screen name="petty-box" options={{ title: 'Cash book' }} />
      <Stack.Screen name="reports" options={{ title: 'Reports' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
    </Stack>
  )
}
