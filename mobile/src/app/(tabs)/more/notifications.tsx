import { Stack } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Reanimated, { FadeIn, FadeOut, LinearTransition, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useNotifications, useReadNotification } from '@/data/hooks'
import type { AppNotification } from '@/data/types'
import { space, useTheme } from '@/theme'
import { ago } from '@/ui/format'
import { feel } from '@/ui/haptics'
import { Card, EmptyState, Failed, Icon, Loading, Screen, SectionHeader, Segmented, StatusDot, Text } from '@/ui/kit'
import { KIND, KindTile, openNotice, routeFor } from '@/ui/notice'

type Show = 'all' | 'unread'

const glideRows = LinearTransition.springify().damping(26).stiffness(260)

const GO: Record<AppNotification['kind'], string> = {
  order_breached: 'Open the order',
  link_check_failed: 'See counties',
  security_alert: 'See sign-ins',
  lead_follow_up: 'Open',
}

function dayOf(iso: string) {
  const d = new Date(iso)
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const diff = Math.round((start.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000)
  return diff <= 0 ? 'Today' : diff === 1 ? 'Yesterday' : 'Earlier'
}

export default function Notifications() {
  const q = useNotifications()
  const read = useReadNotification()
  const [show, setShow] = useState<Show>('all')
  const [hold, setHold] = useState<ReadonlySet<string>>(new Set())
  const items = q.data?.items ?? []
  const unread = q.data?.unread_count ?? 0
  const list = show === 'unread' ? items.filter((n) => !n.read_at || hold.has(n.id)) : items
  const groups = ['Today', 'Yesterday', 'Earlier'].map((label) => ({ label, rows: list.filter((n) => dayOf(n.created_at) === label) })).filter((g) => g.rows.length)
  const mark = (id: string) => {
    if (show === 'unread') setHold((h) => new Set([...h, id]))
    read.mutate(id)
  }
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Stack.Screen options={{ title: 'Notifications' }} />
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !items.length ? (
        <EmptyState icon="notifications-outline" title="All quiet" text="Late orders, county sites that go down and new sign-ins show here." />
      ) : (
        <>
          <Segmented
            options={[
              ['all', 'All'],
              ['unread', unread ? `Unread · ${unread}` : 'Unread'],
            ]}
            value={show}
            onChange={(v) => {
              setHold(new Set())
              setShow(v)
            }}
          />
          {!list.length ? (
            <Reanimated.View entering={FadeIn.duration(200)}>
              <EmptyState icon="checkmark-done-outline" title="You're all caught up" text="Nothing new since you last looked." />
            </Reanimated.View>
          ) : null}
          {groups.map((g, gi) => (
            <Reanimated.View key={g.label} layout={glideRows} entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)} style={{ gap: space[2] }}>
              <SectionHeader
                label={g.label}
                action={gi === 0 && unread ? 'Mark all read' : undefined}
                onAction={() => {
                  feel('done')
                  read.mutate(undefined)
                }}
              />
              <Card flush>
                {g.rows.map((n, i) => (
                  <Reanimated.View key={n.id} layout={glideRows} entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)}>
                    <Row n={n} last={i === g.rows.length - 1} onRead={() => mark(n.id)} onOpen={() => openNotice(n, mark)} />
                  </Reanimated.View>
                ))}
              </Card>
            </Reanimated.View>
          ))}
          {unread ? (
            <Text v="footnote" tone="muted" style={{ textAlign: 'center', paddingHorizontal: space[6] }}>
              Swipe a new one to the left to mark it read.
            </Text>
          ) : null}
        </>
      )}
    </Screen>
  )
}

function Row({ n, last, onRead, onOpen }: { n: AppNotification; last: boolean; onRead: () => void; onOpen: () => void }) {
  const { c } = useTheme()
  const x = useSharedValue(0)
  const fresh = !n.read_at
  const goes = !!routeFor(n.link)
  const swipe = usePanGesture({
    activeOffsetX: [-14, 14],
    failOffsetY: [-10, 10],
    enabled: fresh,
    onUpdate: (e) => {
      'worklet'
      const d = Math.min(0, e.translationX)
      x.set(d > -96 ? d : -96 - Math.sqrt(-96 - d) * 3)
    },
    onDeactivate: (e) => {
      'worklet'
      if (x.get() < -72 || e.velocityX < -700) {
        scheduleOnRN(feel, 'done')
        x.set(
          withTiming(-110, { duration: 140 }, (done) => {
            if (!done) return
            scheduleOnRN(onRead)
            x.set(withSpring(0, { damping: 22, stiffness: 240 }))
          }),
        )
      } else x.set(withSpring(0, { damping: 20, stiffness: 300 }))
    },
  })
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }))
  const under = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [0, -40, -80], [0, 0.6, 1], 'clamp'), transform: [{ scale: interpolate(x.get(), [0, -80], [0.7, 1], 'clamp') }] }))
  return (
    <View style={{ overflow: 'hidden' }}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.successSoft, alignItems: 'flex-end', justifyContent: 'center', paddingRight: space[5] }]}>
        <Reanimated.View style={[{ alignItems: 'center', gap: 2 }, under]}>
          <Icon name="checkmark-done" size={22} color={c.success} />
          <Text v="caption" style={{ fontWeight: '600', color: c.successText }}>
            Read
          </Text>
        </Reanimated.View>
      </View>
      <GestureDetector gesture={swipe}>
        <Reanimated.View style={slide}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${fresh ? 'New. ' : ''}${n.title}. ${n.body}. ${ago(n.created_at)}`}
            accessibilityActions={fresh ? [{ name: 'activate' }, { name: 'markRead', label: 'Mark read' }] : undefined}
            onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'markRead' ? onRead() : onOpen())}
            onPress={onOpen}
            style={({ pressed }) => ({ flexDirection: 'row', gap: space[3], paddingLeft: space[4], backgroundColor: pressed ? c.surfacePressed : c.surface })}
          >
            <View style={{ paddingTop: 14 }}>
              <KindTile kind={n.kind} read={!fresh} />
            </View>
            <View style={{ flex: 1, paddingVertical: 14, paddingRight: space[4], gap: 2, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                <Text v="caption" tone={fresh ? 'secondary' : 'muted'} style={{ flex: 1, fontWeight: '600' }} numberOfLines={1}>
                  {KIND[n.kind].label}
                </Text>
                <Text v="caption" tone="muted" style={{ fontWeight: '400' }}>
                  {ago(n.created_at)}
                </Text>
                {fresh ? <StatusDot color={c.accent} size={8} /> : null}
              </View>
              <Text v="callout" tone={fresh ? undefined : 'secondary'} style={{ fontWeight: fresh ? '600' : '500' }}>
                {n.title}
              </Text>
              <Text v="footnote" tone="muted" numberOfLines={3}>
                {n.body}
              </Text>
              {goes ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 4 }}>
                  <Text v="caption" style={{ fontWeight: '600', color: c.accent }}>
                    {GO[n.kind]}
                  </Text>
                  <Icon name="chevron-forward" size={12} color={c.accent} />
                </View>
              ) : null}
            </View>
          </Pressable>
        </Reanimated.View>
      </GestureDetector>
    </View>
  )
}
