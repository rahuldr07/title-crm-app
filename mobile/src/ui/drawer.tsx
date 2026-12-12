import * as Haptics from 'expo-haptics'
import { router, usePathname } from 'expo-router'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Animated, Easing, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { canApprove, menuFor, roleKind, ROLE_TITLE, type MenuItem } from '@/auth/access'
import { useSession } from '@/auth/session'
import { useApprovals, useConversations, useDraftCount } from '@/data/hooks'
import { radius, space, useTheme } from '@/theme'
import { Avatar, Icon, Text, Txt } from '@/ui/kit'
import { MenuContext } from '@/ui/menu'

export function DrawerProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false)
  const open = useCallback(() => {
    void Haptics.selectionAsync()
    setShown(true)
  }, [])
  const value = useMemo(() => ({ open }), [open])
  return (
    <MenuContext value={value}>
      {children}
      {shown ? <Drawer onClose={() => setShown(false)} /> : null}
    </MenuContext>
  )
}

function Drawer({ onClose }: { onClose: () => void }) {
  const { c, shadow } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { me, has } = useSession()
  const path = usePathname()
  const panel = Math.min(330, Math.round(width * 0.84))
  const [x] = useState(() => new Animated.Value(-panel))
  const groups = menuFor(has)
  const badges = useBadges(has)
  useEffect(() => {
    Animated.timing(x, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()
  }, [x])
  const close = (then?: () => void) =>
    Animated.timing(x, { toValue: -panel, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      onClose()
      then?.()
    })
  const go = (route: string) => close(() => router.navigate(route as '/home'))
  const fade = x.interpolate({ inputRange: [-panel, 0], outputRange: [0, 1] })
  const active = (i: MenuItem) => path === i.route || (i.route !== '/more' && path.startsWith(`${i.route}/`) && !groups.some((g) => g.items.some((o) => o !== i && path.startsWith(o.route) && o.route.length > i.route.length)))
  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent>
      <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.overlay, opacity: fade }}>
        <Pressable accessibilityLabel="Close menu" style={{ flex: 1 }} onPress={() => close()} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width: panel, backgroundColor: c.background, borderTopRightRadius: radius.sheet, borderBottomRightRadius: radius.sheet, transform: [{ translateX: x }] }, shadow.sheet]}>
        <View style={{ paddingTop: insets.top + space[3], paddingHorizontal: space[4], paddingBottom: space[3], gap: space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="document-text" size={19} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text v="headline">Title CRM</Text>
              <Text v="footnote" tone="muted" numberOfLines={1}>
                {me?.company_name}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close menu" hitSlop={10} onPress={() => close()}>
              <Icon name="close" size={22} color={c.textSecondary} />
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Search" onPress={() => go('/search')} style={({ pressed }) => ({ height: 44, borderRadius: radius.pill, backgroundColor: pressed ? c.surfacePressed : c.surface, flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[4] })}>
            <Icon name="search" size={18} color={c.textMuted} />
            <Text v="subhead" tone="muted">
              Search
            </Text>
          </Pressable>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space[2], paddingBottom: space[4] }}>
          {groups.map((g) => (
            <View key={g.group || 'main'} style={{ marginTop: g.group ? space[4] : 0 }}>
              {g.group ? (
                <Text v="footnote" tone="muted" style={{ paddingHorizontal: space[3], marginBottom: space[1], fontWeight: '500' }}>
                  {g.group}
                </Text>
              ) : null}
              {g.items.map((i) => {
                const on = active(i)
                const n = i.badge ? badges[i.badge] : 0
                return (
                  <Pressable
                    key={i.route}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={n ? `${i.label}, ${n}` : i.label}
                    onPress={() => go(i.route)}
                    style={({ pressed }) => ({ height: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[3], backgroundColor: on ? c.surface : pressed ? c.surfacePressed : 'transparent' })}
                  >
                    <Icon name={i.icon} size={20} color={on ? c.accent : c.textSecondary} />
                    <Text v="body" style={{ flex: 1, fontWeight: on ? '600' : '400' }} numberOfLines={1}>
                      {i.label}
                    </Text>
                    {n ? (
                      <View style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: radius.pill, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                        <Txt style={{ color: c.accent, fontSize: 12, lineHeight: 14, fontWeight: '600' }}>{n > 99 ? '99+' : n}</Txt>
                      </View>
                    ) : null}
                  </Pressable>
                )
              })}
            </View>
          ))}
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel="Your account" onPress={() => go('/more')} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: insets.bottom + space[4], borderTopWidth: 1, borderTopColor: c.border, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}>
          <Avatar name={me?.name ?? '?'} size={36} />
          <View style={{ flex: 1 }}>
            <Text v="callout" style={{ fontWeight: '600' }} numberOfLines={1}>
              {me?.name}
            </Text>
            <Text v="footnote" tone="muted">
              {ROLE_TITLE[roleKind(has)]}
            </Text>
          </View>
          <Icon name="chevron-forward" size={16} color={c.borderStrong} />
        </Pressable>
      </Animated.View>
    </Modal>
  )
}

function useBadges(has: (k: string) => boolean) {
  const inbox = useDraftCount(has('intake.view'))
  const chats = useConversations()
  const approvals = useApprovals(canApprove(has))
  return {
    inbox: has('intake.view') ? (inbox.data ?? 0) : 0,
    chat: has('chat.use') ? (chats.data ?? []).filter((x) => x.unread > 0 && (!x.muted || x.mentions > 0)).length : 0,
    approvals: approvals.items.length,
  }
}
