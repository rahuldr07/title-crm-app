import { useState, type ReactNode } from 'react'
import { Alert, Pressable } from 'react-native'
import { source } from '@/data/hooks'
import { needsStepUp } from '@/data/source'
import type { StepUpKind } from '@/data/types'
import { useTheme } from '@/theme'
import { CODE_LENGTH, CodeBoxes } from './code'
import { feel } from './haptics'
import { Banner, Button, Field, Linger, Sheet, Text } from './kit'

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme()
  return (
    <Pressable accessibilityRole="button" hitSlop={10} onPress={onPress} style={{ minHeight: 32, justifyContent: 'center', alignSelf: 'center' }}>
      <Text v="subhead" style={{ fontWeight: '600', color: c.accent }}>
        {label}
      </Text>
    </Pressable>
  )
}

const TEXT: Record<StepUpKind, string> = {
  totp: 'Enter the 6-digit code from your authenticator app. You stay confirmed for 5 minutes.',
  password: 'Enter your password. You stay confirmed for 5 minutes.',
  recovery_code: 'Enter one of your saved recovery codes. That code is used up after this.',
}

function StepUpSheet({ hasApp, onClose, onDone }: { hasApp: boolean; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<StepUpKind>(hasApp ? 'totp' : 'password')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = async (v: string) => {
    setBusy(true)
    setError(null)
    try {
      await source.stepUp(kind, v.trim())
      feel('done')
      onDone()
    } catch (e) {
      feel('failed')
      setValue('')
      setError(e instanceof Error ? e.message : 'That did not match. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const pick = (k: StepUpKind) => (feel('pick'), setKind(k), setValue(''), setError(null))
  return (
    <Sheet open onClose={onClose} title="Confirm it's you" subtitle={TEXT[kind]}>
      {kind === 'totp' ? (
        <CodeBoxes key={kind} value={value} onChange={setValue} onComplete={(v) => void send(v)} disabled={busy} invalid={!!error} />
      ) : (
        <Field key={kind} label={kind === 'password' ? 'Password' : 'Recovery code'} value={value} onChange={setValue} secure={kind === 'password'} autoFocus autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => value && void send(value)} />
      )}
      {error ? <Banner tone="danger" icon="alert-circle-outline" text={error} /> : null}
      <Button label="Confirm" busy={busy} disabled={kind === 'totp' ? value.length < CODE_LENGTH : value.trim().length < 4} onPress={() => void send(value)} />
      {kind !== 'totp' && hasApp ? <Link label="Use my authenticator app" onPress={() => pick('totp')} /> : null}
      {kind !== 'password' ? <Link label="Use my password" onPress={() => pick('password')} /> : null}
      {kind !== 'recovery_code' ? <Link label="Use a recovery code" onPress={() => pick('recovery_code')} /> : null}
    </Sheet>
  )
}

export function useStepUp(hasApp: boolean, onCancel?: () => void): { guard: (run: () => Promise<void>) => Promise<void>; sheet: ReactNode } {
  const [retry, setRetry] = useState<(() => void) | null>(null)
  const guard = async (run: () => Promise<void>) => {
    try {
      await run()
    } catch (e) {
      if (needsStepUp(e)) setRetry(() => () => void guard(run))
      else {
        feel('failed')
        Alert.alert('That did not work', e instanceof Error ? e.message : 'Try again in a moment.')
      }
    }
  }
  const sheet = (
    <Linger>
      {retry ? (
        <StepUpSheet
          hasApp={hasApp}
          onClose={() => (setRetry(null), onCancel?.())}
          onDone={() => {
            const r = retry
            setRetry(null)
            r()
          }}
        />
      ) : null}
    </Linger>
  )
  return { guard, sheet }
}
