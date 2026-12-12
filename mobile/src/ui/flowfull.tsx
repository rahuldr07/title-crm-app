import { useState } from 'react'
import { Modal, Pressable, View } from 'react-native'
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius, space, useTheme } from '@/theme'
import { FlowChart, flowSize, type FlowRow } from '@/ui/flow'
import { Icon, Text } from '@/ui/kit'

const MAX = 4

function Round({ icon, label, onPress }: { icon: 'add' | 'remove' | 'scan-outline' | 'close'; label: string; onPress: () => void }) {
  const { c, shadow } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={({ pressed }) => [{ width: 44, height: 44, borderRadius: 22, backgroundColor: pressed ? c.surfacePressed : c.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border }, shadow.card]}>
      <Icon name={icon} size={20} color={c.text} />
    </Pressable>
  )
}

function Canvas({ rows, area }: { rows: FlowRow[]; area: { width: number; height: number } }) {
  const { c } = useTheme()
  const box = { width: area.width, height: area.height - 64 }
  const w = Math.max(560, box.width)
  const size = { width: w, height: Math.max((box.height * w) / box.width, flowSize(rows) * 40) }
  const fit = Math.min(box.width / size.width, box.height / size.height) * 0.96
  const scale = useSharedValue(fit)
  const tx = useSharedValue(0)
  const ty = useSharedValue(0)
  const [zoom, setZoom] = useState(1)
  const report = (s: number) => setZoom(Math.round((s / fit) * 100) / 100)
  const clamp = (s: number) => {
    'worklet'
    return Math.min(Math.max(s, fit * 0.6), MAX)
  }
  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet'
      const next = clamp(scale.value * e.scaleChange)
      const ratio = next / scale.value
      const fx = e.focalX - box.width / 2
      const fy = e.focalY - box.height / 2
      tx.value = fx - (fx - tx.value) * ratio
      ty.value = fy - (fy - ty.value) * ratio
      scale.value = next
    },
    onDeactivate: () => {
      'worklet'
      scheduleOnRN(report, scale.value)
    },
  })
  const pan = usePanGesture({
    maxPointers: 2,
    onUpdate: (e) => {
      'worklet'
      tx.value += e.changeX
      ty.value += e.changeY
    },
  })
  const tap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: (e) => {
      'worklet'
      if (e.canceled) return
      const zoomed = scale.value > fit * 1.15
      const next = zoomed ? fit : clamp(fit * 2.4)
      const fx = e.x - box.width / 2
      const fy = e.y - box.height / 2
      tx.value = withTiming(zoomed ? 0 : fx - (fx - tx.value) * (next / scale.value))
      ty.value = withTiming(zoomed ? 0 : fy - (fy - ty.value) * (next / scale.value))
      scale.value = withTiming(next)
      scheduleOnRN(report, next)
    },
  })
  const gesture = useSimultaneousGestures(pinch, pan, tap)
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }] }))
  const step = (by: number) => {
    const now = scale.get()
    const next = Math.min(Math.max(now * by, fit * 0.6), MAX)
    tx.set(withTiming(tx.get() * (next / now)))
    ty.set(withTiming(ty.get() * (next / now)))
    scale.set(withTiming(next))
    report(next)
  }
  const reset = () => {
    tx.set(withTiming(0))
    ty.set(withTiming(0))
    scale.set(withTiming(fit))
    report(fit)
  }
  return (
    <>
      <GestureDetector gesture={gesture}>
        <View style={{ width: box.width, height: box.height, overflow: 'hidden', backgroundColor: c.surface }}>
          <Animated.View style={[{ position: 'absolute', left: (box.width - size.width) / 2, top: (box.height - size.height) / 2, width: size.width, height: size.height }, style]}>
            <FlowChart rows={rows} size={size} />
          </Animated.View>
        </View>
      </GestureDetector>
      <View style={{ height: 64, flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[4], borderTopWidth: 1, borderColor: c.border }}>
        <View style={{ paddingHorizontal: space[3], paddingVertical: 6, borderRadius: radius.pill, backgroundColor: c.surfaceMuted }}>
          <Text v="caption" tone="secondary" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>{`${Math.round(zoom * 100)}%`}</Text>
        </View>
        <View style={{ flex: 1 }} />
        <Round icon="remove" label="Zoom out" onPress={() => step(1 / 1.5)} />
        <Round icon="add" label="Zoom in" onPress={() => step(1.5)} />
        <Round icon="scan-outline" label="Fit the whole chart" onPress={reset} />
      </View>
    </>
  )
}

export function FlowFull({ open, rows, title, onClose }: { open: boolean; rows: FlowRow[]; title: string; onClose: () => void }) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.surface, paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: 1, borderColor: c.border }}>
          <View style={{ flex: 1 }}>
            <Text v="headline">{title}</Text>
            <Text v="caption" tone="secondary">
              Pinch or use + and − to zoom. Drag to move. Double tap to zoom in or fit.
            </Text>
          </View>
          <Round icon="close" label="Close the chart" onPress={onClose} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space[4], paddingTop: space[2] }}>
          {['Clients', 'Departments', 'People'].map((h) => (
            <Text key={h} v="caption" tone="muted" style={{ fontWeight: '600' }}>
              {h}
            </Text>
          ))}
        </View>
        <View style={{ flex: 1, marginBottom: insets.bottom }} onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
          {open && box ? <Canvas key={`${box.width}x${box.height}`} rows={rows} area={box} /> : null}
        </View>
      </GestureHandlerRootView>
    </Modal>
  )
}
