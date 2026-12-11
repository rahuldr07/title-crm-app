import { Stack, useLocalSearchParams } from 'expo-router'
import { EmptyState, Screen } from '@/ui/kit'

export default function Soon() {
  const { name } = useLocalSearchParams<{ name?: string }>()
  return (
    <Screen>
      <Stack.Screen options={{ title: name ?? '' }} />
      <EmptyState icon="construct-outline" title={`${name ?? 'This'} is on the way`} text="This part of the web app comes to the phone in a later release. You can use it on the web today." />
    </Screen>
  )
}
