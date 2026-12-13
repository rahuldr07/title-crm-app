import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Reanimated, { Easing, SlideInUp, SlideOutUp, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { useNotifications, useReadNotification } from '@/data/hooks'
import type { AppNotification } from '@/data/types'
import { radius, space, useTheme } from '@/theme'
import { ago } from '@/ui/format'
import { feel } from '@/ui/haptics'
import { Icon, type IconName, Text } from '@/ui/kit'

type Kind = AppNotification['kind']
type Tone = 'danger' | 'warning' | 'info' | 'accent'

export const KIND: Record<Kind, { icon: IconName; tone: Tone; label: string }> = {
  order_breached: { icon: 'alarm', tone: 'danger', label: 'Late order' },
  link_check_failed: { icon: 'globe', tone: 'warning', label: 'County site' },
  lead_follow_up: { icon: 'chatbubble-ellipses', tone: 'accent', label: 'Follow-up' },
  security_alert: { icon: 'shield-checkmark', tone: 'info', label: 'Security' },
}

export function useToneColors(tone: Tone) {
  const { c } = useTheme()
  if (tone === 'danger') return { fg: c.danger, bg: c.dangerSoft }
  if (tone === 'warning') return { fg: c.warning, bg: c.warningSoft }
  if (tone === 'accent') return { fg: c.accent, bg: c.accentSoft }
  return { fg: c.text, bg: c.surfaceMuted }
}

export function KindTile({ kind, read, size = 40 }: { kind: Kind; read?: boolean; size?: number }) {
  const { c } = useTheme()
  const k = KIND[kind]
  const t = useToneColors(k.tone)
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: read ? c.surfaceMuted : t.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={read ? (`${k.icon}-outline` as IconName) : k.icon} size={size * 0.5} color={read ? c.textMuted : t.fg} />
    </View>
  )
}

export function routeFor(link: string | null): string | null {
  if (!link) return null
  const order = /^\/orders\/([^/?#]+)$/.exec(link)
  if (order) return `/orders/${order[1]}`
  const staff = /^\/staff\/([^/?#]+)$/.exec(link)
  if (staff) return `/people/${staff[1]}`
  if (link === '/orders') return '/orders'
  if (link === '/linkcheck') return '/more/counties'
  if (link === '/security') return '/more/sign-ins'
  return null
}

export function openNotice(n: AppNotification, read: (id: string) => void) {
  if (!n.read_at) read(n.id)
  const to = routeFor(n.link)
  if (to) router.push(to as never)
}

export function NoticeBanner() {
  const q = useNotifications()
  const read = useReadNotification()
  const items = q.data?.items
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null)
  const [shown, setShown] = useState<AppNotification | null>(null)
  if (items && !known) setKnown(new Set(items.map((n) => n.id)))
  if (items && known) {
    const fresh = items.filter((n) => !known.has(n.id))
    if (fresh.length) {
      setKnown(new Set([...known, ...fresh.map((n) => n.id)]))
      const first = fresh.find((n) => !n.read_at)
      if (first) {
        setShown(first)
        feel(KIND[first.kind].tone === 'danger' || first.kind === 'security_alert' ? 'careful' : 'pick')
      }
    }
  }
  useEffect(() => {
    if (!shown) return
    const t = setTimeout(() => setShown(null), 6000)
    return () => clearTimeout(t)
  }, [shown])
  return shown ? <Toast key={shown.id} n={shown} onClose={() => setShown(null)} onOpen={() => { setShown(null); openNotice(shown, (id) => read.mutate(id)) }} /> : null
}

function Toast({ n, onClose, onOpen }: { n: AppNotification; onClose: () => void; onOpen: () => void }) {
  const { c, shadow, dark } = useTheme()
  const insets = useSafeAreaInsets()
  const still = useReducedMotion()
  const y = useSharedValue(0)
  const flick = usePanGesture({
    onUpdate: (e) => {
      'worklet'
      const d = e.translationY
      y.set(d <= 0 ? d : Math.sqrt(d) * 3)
    },
    onDeactivate: (e) => {
      'worklet'
      if (y.get() < -30 || e.velocityY < -500) y.set(withTiming(-220, { duration: 180, easing: Easing.out(Easing.quad) }, (done) => done && scheduleOnRN(onClose)))
      else y.set(withSpring(0, { damping: 18, stiffness: 260 }))
    },
  })
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }))
  const entering = still ? FadeIn.duration(160) : SlideInUp.springify().damping(20).stiffness(220).mass(0.9)
  const exiting = still ? FadeOut.duration(120) : SlideOutUp.duration(220)
  return (
    <Reanimated.View entering={entering} exiting={exiting} pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[2], left: space[3], right: space[3], zIndex: 50 }}>
      <GestureDetector gesture={flick}>
        <Reanimated.View style={moved}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${n.title}. ${n.body}`}
            accessibilityHint="Opens it. Swipe up to dismiss."
            onPress={onOpen}
            style={({ pressed }) => [
              { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], paddingRight: space[4], borderRadius: radius.sheet - 6, backgroundColor: pressed ? c.surfacePressed : c.surfaceRaised, borderWidth: dark ? 1 : 0, borderColor: c.border },
              shadow.sheet,
            ]}
          >
            <KindTile kind={n.kind} size={42} />
            <View style={{ flex: 1, gap: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                <Text v="caption" tone="muted" style={{ flex: 1, fontWeight: '600' }} numberOfLines={1}>
                  {KIND[n.kind].label}
                </Text>
                <Text v="caption" tone="muted">
                  {ago(n.created_at)}
                </Text>
              </View>
              <Text v="subhead" style={{ fontWeight: '600' }} numberOfLines={1}>
                {n.title}
              </Text>
              <Text v="footnote" tone="secondary" numberOfLines={2}>
                {n.body}
              </Text>
            </View>
          </Pressable>
        </Reanimated.View>
      </GestureDetector>
      <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: 6, backgroundColor: c.borderStrong, opacity: 0.35 }} />
    </Reanimated.View>
  )
}

export function Bell({ unread, onPress }: { unread: number; onPress: () => void }) {
  const { c } = useTheme()
  const still = useReducedMotion()
  const swing = useSharedValue(0)
  const pop = useSharedValue(1)
  const [seen, setSeen] = useState(unread)
  if (seen !== unread) {
    if (unread > seen && !still) {
      const t = { duration: 90, easing: Easing.inOut(Easing.quad) }
      swing.set(withSequence(withTiming(16, t), withTiming(-14, t), withTiming(10, t), withTiming(-6, t), withTiming(0, t)))
      pop.set(withSequence(withTiming(1.35, { duration: 120 }), withSpring(1, { damping: 10, stiffness: 260 })))
    }
    setSeen(unread)
  }
  const ring = useAnimatedStyle(() => ({ transform: [{ translateY: -8 }, { rotate: `${swing.get()}deg` }, { translateY: 8 }] }))
  const badge = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }))
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'} onPress={onPress} hitSlop={6} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Reanimated.View style={ring}>
        <Icon name={unread ? 'notifications' : 'notifications-outline'} size={22} color={c.text} />
      </Reanimated.View>
      {unread ? (
        <Reanimated.View style={[{ position: 'absolute', top: 6, right: 5, minWidth: 17, height: 17, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.accent, borderWidth: 2, borderColor: c.background, alignItems: 'center', justifyContent: 'center' }, badge]}>
          <Text v="caption" style={{ fontSize: 10, lineHeight: 12, fontWeight: '700', color: c.textOnDanger }}>
            {unread > 9 ? '9+' : unread}
          </Text>
        </Reanimated.View>
      ) : null}
    </Pressable>
  )
}
