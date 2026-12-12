import * as Haptics from 'expo-haptics'
import * as SecureStore from 'expo-secure-store'
import { useSyncExternalStore } from 'react'
import { Platform } from 'react-native'

export type Feel = 'pick' | 'press' | 'firm' | 'done' | 'careful' | 'failed' | 'edge'

const KEY = 'vibration'
const android: Record<Feel, Haptics.AndroidHaptics> = {
  pick: Haptics.AndroidHaptics.Segment_Tick,
  press: Haptics.AndroidHaptics.Virtual_Key,
  firm: Haptics.AndroidHaptics.Gesture_Start,
  done: Haptics.AndroidHaptics.Confirm,
  careful: Haptics.AndroidHaptics.Long_Press,
  failed: Haptics.AndroidHaptics.Reject,
  edge: Haptics.AndroidHaptics.Clock_Tick,
}

let on = true
let last = 0
const listeners = new Set<() => void>()

const ios = (f: Feel) => {
  if (f === 'pick') return Haptics.selectionAsync()
  if (f === 'press') return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  if (f === 'firm') return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
  if (f === 'edge') return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid)
  if (f === 'done') return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  if (f === 'careful') return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
  return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
}

export function feel(f: Feel) {
  if (!on || Platform.OS === 'web') return
  const now = Date.now()
  if (now - last < 80) return
  last = now
  const run = Platform.OS === 'android' ? Haptics.performAndroidHapticsAsync(android[f]) : ios(f)
  void run.catch(() => undefined)
}

const set = (v: boolean) => {
  on = v
  for (const l of listeners) l()
}

export function loadVibration() {
  const got = Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(KEY) ?? null) : SecureStore.getItemAsync(KEY)
  void got.then((v) => set(v !== 'off')).catch(() => undefined)
}

export function setVibration(v: boolean) {
  set(v)
  const s = v ? 'on' : 'off'
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, s)
  else void SecureStore.setItemAsync(KEY, s).catch(() => undefined)
  if (v) feel('pick')
}

export function useVibration() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => on,
  )
}
