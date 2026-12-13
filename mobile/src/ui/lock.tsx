import { useEffect, useRef } from 'react'
import { View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLock } from '@/auth/lock'
import { useSession } from '@/auth/session'
import { layout, radius, space, useTheme } from '@/theme'
import { Avatar, Button, Icon, Sheet, Text, type IconName } from '@/ui/kit'

const ICON: Record<string, IconName> = { face: 'scan-outline', finger: 'finger-print-outline', iris: 'eye-outline', none: 'lock-closed-outline' }

export function LockScreen() {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const { me, signOut } = useSession()
  const lock = useLock()
  const tried = useRef(false)
  useEffect(() => {
    if (tried.current) return
    tried.current = true
    void lock.unlock()
  }, [lock])
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(240)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.background, paddingTop: insets.top + space[10], paddingBottom: insets.bottom + space[6], paddingHorizontal: layout.gutter, alignItems: 'center' }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[4] }}>
        <Avatar name={me?.name ?? 'Title CRM'} size={64} />
        <View style={{ alignItems: 'center', gap: space[1] }}>
          <Text v="title">Title CRM is locked</Text>
          <Text v="subhead" tone="muted">
            {me ? `Signed in as ${me.name}` : 'Unlock to carry on'}
          </Text>
        </View>
        {lock.error ? (
          <Text v="footnote" tone="danger" style={{ textAlign: 'center', maxWidth: 300 }}>
            {lock.error}
          </Text>
        ) : null}
      </View>
      <View style={{ alignSelf: 'stretch', gap: space[3] }}>
        <View style={{ alignSelf: 'center', width: 72, height: 72, borderRadius: radius.pill, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space[2] }}>
          <Icon name={ICON[lock.kind] ?? 'lock-closed-outline'} size={34} color={c.accent} />
        </View>
        <Button label={`Unlock with ${lock.label}`} onPress={() => void lock.unlock()} />
        <Button label="Sign out and sign in again" variant="ghost" onPress={() => void signOut()} />
      </View>
    </Animated.View>
  )
}

export function LockOffer() {
  const { me } = useSession()
  const lock = useLock()
  const open = !!me && lock.ready && lock.kind !== 'none' && !lock.enabled && !lock.asked
  return (
    <Sheet open={open} onClose={lock.markAsked} title={`Open Title CRM with ${lock.label}?`} subtitle={`Title CRM will ask for ${lock.label} each time you open it, so only you can see your work on this phone.`}>
      <View style={{ gap: space[2] }}>
        <Button
          label={`Use ${lock.label}`}
          icon={ICON[lock.kind]}
          onPress={() =>
            void lock.turnOn().then((ok) => {
              if (ok) lock.markAsked()
            })
          }
        />
        <Button label="Not now" variant="ghost" onPress={lock.markAsked} />
        <Text v="footnote" tone="muted" style={{ textAlign: 'center' }}>
          You can change this any time in More.
        </Text>
      </View>
    </Sheet>
  )
}
