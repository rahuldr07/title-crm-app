import * as LocalAuthentication from 'expo-local-authentication'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppState, Platform } from 'react-native'
import { readKey, writeKey } from '@/ui/store'
import { feel } from '@/ui/haptics'

const KEY = 'app-lock'
const ASKED = 'app-lock-asked'
const GRACE_MS = 30_000

export type Biometric = 'face' | 'finger' | 'iris' | 'none'

type Lock = {
  ready: boolean
  kind: Biometric
  label: string
  enabled: boolean
  locked: boolean
  asked: boolean
  unlock: () => Promise<boolean>
  turnOn: () => Promise<boolean>
  turnOff: () => void
  markAsked: () => void
  error: string | null
}

const LockContext = createContext<Lock | null>(null)

export const biometricLabel = (kind: Biometric) =>
  kind === 'face' ? (Platform.OS === 'ios' ? 'Face ID' : 'face unlock') : kind === 'finger' ? (Platform.OS === 'ios' ? 'Touch ID' : 'fingerprint') : kind === 'iris' ? 'iris unlock' : 'your phone lock'

async function detect(): Promise<Biometric> {
  if (Platform.OS === 'web') return 'none'
  try {
    if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return 'none'
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync()
    if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) return 'face'
    if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) return 'finger'
    if (types.includes(LocalAuthentication.AuthenticationType.IRIS)) return 'iris'
    return 'none'
  } catch {
    return 'none'
  }
}

const failText = (e: string) =>
  e === 'lockout' ? 'Too many tries. Unlock your phone with its passcode, then try again.' : e === 'not_enrolled' ? 'Nothing is set up on this phone to unlock with.' : e === 'user_cancel' || e === 'system_cancel' || e === 'app_cancel' ? null : 'That did not match. Try again.'

export function LockProvider({ signedIn, loading, children }: { signedIn: boolean; loading: boolean; children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [kind, setKind] = useState<Biometric>('none')
  const [enabled, setEnabled] = useState(false)
  const [asked, setAsked] = useState(true)
  const [locked, setLocked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const away = useRef<number | null>(null)
  const before = useRef<boolean | null>(null)

  useEffect(() => {
    if (loading) return
    if (before.current === false && signedIn) setLocked(false)
    before.current = signedIn
  }, [loading, signedIn])

  useEffect(() => {
    void (async () => {
      const [k, on, was] = await Promise.all([detect(), readKey(KEY), readKey(ASKED)])
      setKind(k)
      const active = on === '1' && k !== 'none'
      setEnabled(active)
      setAsked(was === '1')
      setLocked(active)
      setReady(true)
    })()
  }, [])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') away.current = Date.now()
      if (s === 'active' && away.current !== null) {
        if (enabled && Date.now() - away.current > GRACE_MS) setLocked(true)
        away.current = null
      }
    })
    return () => sub.remove()
  }, [enabled])

  const check = useCallback(async (prompt: string) => {
    setError(null)
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: prompt, cancelLabel: 'Cancel', disableDeviceFallback: false })
    if (r.success) {
      feel('done')
      return true
    }
    const why = failText(r.error)
    if (why) feel('failed')
    setError(why)
    return false
  }, [])

  const value = useMemo<Lock>(
    () => ({
      ready,
      kind,
      label: biometricLabel(kind),
      enabled,
      locked: signedIn && enabled && locked,
      asked,
      error,
      unlock: async () => {
        const ok = await check('Unlock Title CRM')
        if (ok) setLocked(false)
        return ok
      },
      turnOn: async () => {
        if (kind === 'none') return false
        const ok = await check(`Use ${biometricLabel(kind)} for Title CRM`)
        if (!ok) return false
        setEnabled(true)
        setLocked(false)
        void writeKey(KEY, '1')
        return true
      },
      turnOff: () => {
        setEnabled(false)
        setLocked(false)
        void writeKey(KEY, null)
      },
      markAsked: () => {
        setAsked(true)
        void writeKey(ASKED, '1')
      },
    }),
    [ready, kind, enabled, signedIn, locked, asked, error, check],
  )
  return <LockContext.Provider value={value}>{children}</LockContext.Provider>
}

export function useLock(): Lock {
  const l = useContext(LockContext)
  if (!l) throw new Error('useLock needs LockProvider')
  return l
}
