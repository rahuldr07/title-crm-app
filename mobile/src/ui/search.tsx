import { router } from 'expo-router'
import { Pressable } from 'react-native'
import { radius, space, useTheme } from '@/theme'
import { Icon, Text } from '@/ui/kit'

export function SearchEntry({ hint }: { hint: string }) {
  const { c, dark } = useTheme()
  return (
    <Pressable
      accessibilityRole="search"
      accessibilityLabel="Search everything"
      onPress={() => router.push('/search')}
      style={({ pressed }) => ({ height: 52, borderRadius: radius.pill, backgroundColor: pressed ? c.surfacePressed : dark ? c.surface : c.surfaceMuted, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[5], gap: space[3], marginBottom: space[4] })}
    >
      <Icon name="search" size={17} color={c.textMuted} />
      <Text v="callout" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
        {hint}
      </Text>
    </Pressable>
  )
}

export function searchHint(has: (k: string) => boolean) {
  return has('people.view') || has('clients.view') ? 'Search orders, people and more' : 'Search orders and counties'
}
