import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native'
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSession } from '@/auth/session'
import { source } from '@/data/hooks'
import { layout, radius, space, useTheme } from '@/theme'
import { Avatar, Banner, Button, Field, Icon, Text, type IconName } from '@/ui/kit'
import { feel } from '@/ui/haptics'
import { readKey, writeKey } from '@/ui/store'

type Method = 'email_code' | 'totp' | 'recovery_code'
type Step = 'password' | 'code' | 'forgot' | 'sent'
type Known = { email: string; name: string }

const LAST = 'last-sign-in'
const RESEND_SECONDS = 60
const CODE_LENGTH = 6
const CODE_MISSED = 'That code did not match, or it has expired. Check the newest email, or send a new code.'

const METHOD: Record<Method, { title: string; text: (email: string) => string; icon: IconName; switchTo: string }> = {
  email_code: { title: 'Check your email', text: (e) => `We sent a 6-digit code to ${e}.`, icon: 'mail-outline', switchTo: 'Get a code by email' },
  totp: { title: 'Open your authenticator', text: () => 'Enter the 6-digit code your authenticator app shows for Title CRM.', icon: 'shield-checkmark-outline', switchTo: 'Use my authenticator app' },
  recovery_code: { title: 'Use a recovery code', text: () => 'Enter one of the recovery codes you saved when you set up two-step sign-in. Each code works once.', icon: 'key-outline', switchTo: 'Use a recovery code' },
}

function maskEmail(email: string) {
  const [user = '', domain = ''] = email.split('@')
  if (!domain) return email
  return `${user.slice(0, Math.min(2, user.length))}${'•'.repeat(Math.max(1, Math.min(5, user.length - 2)))}@${domain}`
}

function Steps({ at }: { at: 1 | 2 }) {
  const { c } = useTheme()
  return (
    <View accessibilityLabel={`Step ${at} of 2`} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], marginBottom: space[6] }}>
      {(['Password', 'Verify'] as const).map((name, i) => {
        const done = i + 1 < at
        const now = i + 1 === at
        return (
          <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            {i ? <View style={{ width: 24, height: 2, borderRadius: 1, backgroundColor: done || now ? c.accent : c.border }} /> : null}
            <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: done || now ? c.accent : c.surfaceMuted }}>
              {done ? (
                <Icon name="checkmark" size={14} color="#FFFFFF" />
              ) : (
                <Text v="caption" style={{ color: now ? '#FFFFFF' : c.textMuted }}>
                  {String(i + 1)}
                </Text>
              )}
            </View>
            <Text v="footnote" tone={now ? undefined : 'muted'} style={{ fontWeight: now ? '600' : '400' }}>
              {name}
            </Text>
          </View>
        )
      })}
    </View>
  )
}

function CodeBoxes({ value, onChange, onComplete, disabled, invalid }: { value: string; onChange: (v: string) => void; onComplete: (v: string) => void; disabled: boolean; invalid: boolean }) {
  const { c } = useTheme()
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const [focus, setFocus] = useState(true)
  const set = (raw: string) => {
    const code = raw.replace(/\D/g, '').slice(0, CODE_LENGTH)
    if (code === value) return
    if (code.length > value.length) feel('pick')
    onChange(code)
    if (code.length === CODE_LENGTH) onComplete(code)
  }
  return (
    <Pressable accessibilityLabel="Six-digit sign-in code" onPress={() => input.current?.focus()} style={{ flexDirection: 'row', gap: space[2], justifyContent: 'space-between' }}>
      {Array.from({ length: CODE_LENGTH }, (_, i) => {
        const digit = value[i] ?? ''
        const here = focus && !disabled && (i === value.length || (i === CODE_LENGTH - 1 && value.length === CODE_LENGTH))
        return (
          <View key={i} style={{ flex: 1, height: 60, borderRadius: 14, borderWidth: here || invalid ? 2 : 1, borderColor: invalid ? c.danger : here ? c.accent : digit ? c.borderStrong : c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.6 : 1 }}>
            <Text v="title" style={{ fontVariant: ['tabular-nums'] }}>
              {digit}
            </Text>
            {here && !digit ? <View style={{ position: 'absolute', width: 2, height: 22, borderRadius: 1, backgroundColor: c.accent }} /> : null}
          </View>
        )
      })}
      <TextInput
        ref={input}
        value={value}
        onChangeText={set}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        editable={!disabled}
        autoFocus
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={CODE_LENGTH}
        caretHidden
        accessibilityLabel="Sign-in code"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.01, color: 'transparent', backgroundColor: 'transparent', borderWidth: 0 }}
      />
    </Pressable>
  )
}

function Badge({ icon }: { icon: IconName }) {
  const { c } = useTheme()
  return (
    <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space[4] }}>
      <Icon name={icon} size={26} color={c.accent} />
    </View>
  )
}

function LinkText({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { c } = useTheme()
  return (
    <Pressable accessibilityRole="button" hitSlop={10} disabled={disabled} onPress={onPress} style={{ minHeight: 32, justifyContent: 'center' }}>
      <Text v="subhead" style={{ fontWeight: '600', color: disabled ? c.textMuted : c.accent }}>
        {label}
      </Text>
    </Pressable>
  )
}

export default function SignIn() {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const { refresh } = useSession()
  const [step, setStep] = useState<Step>('password')
  const [known, setKnown] = useState<Known | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [methods, setMethods] = useState<Method[]>([])
  const [method, setMethod] = useState<Method>('email_code')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [left, setLeft] = useState(RESEND_SECONDS)
  const [sends, setSends] = useState(0)
  const working = useRef(false)

  useEffect(() => {
    void readKey(LAST).then((raw) => {
      if (!raw) return
      try {
        const k = JSON.parse(raw) as Known
        if (k.email) {
          setKnown(k)
          setEmail(k.email)
        }
      } catch {
        return
      }
    })
  }, [])

  useEffect(() => {
    if (step !== 'code') return
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(timer)
  }, [step, sends])

  const run = async (f: () => Promise<void>, fallback: string) => {
    if (working.current) return
    working.current = true
    setBusy(true)
    setError(null)
    try {
      await f()
    } catch (e) {
      feel('failed')
      setError(e instanceof Error && e.message ? e.message : fallback)
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  const go = (to: Step) => {
    setError(null)
    setStep(to)
  }

  const remember = async () => {
    const me = await source.me().catch(() => null)
    await writeKey(LAST, JSON.stringify({ email: email.trim(), name: me?.name ?? known?.name ?? '' }))
  }

  const submitPassword = () =>
    run(async () => {
      const next = await source.signIn(email.trim(), password)
      if (next.kind === 'signed_in') {
        await remember()
        feel('done')
        return refresh()
      }
      const ok = next.methods.filter((m): m is Method => m in METHOD)
      const list: Method[] = ok.length ? ok : ['email_code']
      setMethods(list)
      setMethod(list[0]!)
      setCode('')
      setLeft(RESEND_SECONDS)
      setSends((n) => n + 1)
      go('code')
    }, 'That email and password did not match.')

  const submitCode = (value: string) =>
    run(async () => {
      try {
        await source.verify(method, value.trim())
      } catch (e) {
        setCode('')
        throw new Error(e instanceof Error && e.message ? e.message : CODE_MISSED)
      }
      await remember()
      feel('done')
      await refresh()
    }, CODE_MISSED)

  const resend = () =>
    run(async () => {
      await source.resendCode()
      setCode('')
      setLeft(RESEND_SECONDS)
      setSends((n) => n + 1)
      feel('press')
    }, 'The code could not be sent again. Try in a minute.')

  const forgot = () =>
    run(async () => {
      await source.forgotPassword(email.trim())
      feel('done')
      go('sent')
    }, 'The reset email could not be sent. Try again in a minute.')

  const notYou = () => {
    feel('pick')
    setKnown(null)
    setEmail('')
    setPassword('')
    void writeKey(LAST, null)
  }

  const validEmail = /.+@.+/.test(email.trim())
  const shown = maskEmail(email.trim())
  const others = methods.filter((m) => m !== method)

  const body =
    step === 'password' ? (
      <>
        <Text v="largeTitle" accessibilityRole="header">
          {known ? 'Welcome back' : 'Sign in'}
        </Text>
        <Text v="subhead" tone="muted" style={{ marginTop: space[1], marginBottom: space[6] }}>
          {known ? 'Enter your password to open your workspace.' : 'Use the work email your admin invited.'}
        </Text>
        <View style={{ gap: space[4] }}>
          {known ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], paddingLeft: space[4], borderRadius: radius.card, backgroundColor: c.surface }}>
              <Avatar name={known.name || known.email} size={40} />
              <View style={{ flex: 1 }}>
                <Text v="headline" numberOfLines={1}>
                  {known.name || known.email.split('@')[0]}
                </Text>
                <Text v="footnote" tone="muted" numberOfLines={1}>
                  {maskEmail(known.email)}
                </Text>
              </View>
              <LinkText label="Not you?" onPress={notYou} />
            </View>
          ) : (
            <Field label="Work email" value={email} onChange={setEmail} placeholder="name@company.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username" autoCorrect={false} returnKeyType="next" />
          )}
          <Field label="Password" value={password} onChange={setPassword} placeholder="Enter your password" secure autoFocus={!!known} autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={() => validEmail && password && void submitPassword()} />
          <View style={{ alignItems: 'flex-end', marginTop: -space[2] }}>
            <LinkText label="Forgot password?" onPress={() => go('forgot')} />
          </View>
          {error ? <Banner tone="danger" icon="alert-circle-outline" text={error} /> : null}
          <Button label={busy ? 'Signing in…' : 'Sign in'} busy={busy} disabled={!validEmail || !password} onPress={() => void submitPassword()} />
        </View>
      </>
    ) : step === 'code' ? (
      <>
        <Steps at={2} />
        <Badge icon={METHOD[method].icon} />
        <Text v="largeTitle" accessibilityRole="header">
          {METHOD[method].title}
        </Text>
        <Text v="subhead" tone="muted" style={{ marginTop: space[1], marginBottom: space[6] }}>
          {METHOD[method].text(shown)}
        </Text>
        <View style={{ gap: space[4] }}>
          {method === 'recovery_code' ? (
            <Field label="Recovery code" value={code} onChange={setCode} placeholder="xxxx-xxxx" autoCapitalize="none" autoCorrect={false} autoFocus maxLength={32} returnKeyType="go" onSubmitEditing={() => code.trim().length >= 6 && void submitCode(code)} />
          ) : (
            <CodeBoxes key={`${method}-${sends}`} value={code} onChange={(v) => (setCode(v), error && setError(null))} onComplete={(v) => void submitCode(v)} disabled={busy} invalid={!!error} />
          )}
          {error ? <Banner tone="danger" icon="alert-circle-outline" text={error} /> : null}
          <Button label={busy ? 'Checking…' : 'Verify and sign in'} busy={busy} disabled={method === 'recovery_code' ? code.trim().length < 6 : code.length < CODE_LENGTH} onPress={() => void submitCode(code)} />
          <View style={{ alignItems: 'center', gap: space[1] }}>
            {method === 'email_code' ? (
              left > 0 ? (
                <View style={{ minHeight: 32, justifyContent: 'center' }}>
                  <Text v="subhead" tone="muted">
                    {`No email? You can send a new code in ${left}s`}
                  </Text>
                </View>
              ) : (
                <LinkText label="Send a new code" onPress={() => void resend()} disabled={busy} />
              )
            ) : null}
            {others.map((m) => (
              <LinkText key={m} label={METHOD[m].switchTo} onPress={() => (feel('pick'), setMethod(m), setCode(''), setError(null))} />
            ))}
          </View>
        </View>
      </>
    ) : step === 'forgot' ? (
      <>
        <Badge icon="lock-open-outline" />
        <Text v="largeTitle" accessibilityRole="header">
          Reset your password
        </Text>
        <Text v="subhead" tone="muted" style={{ marginTop: space[1], marginBottom: space[6] }}>
          Enter your work email and we will send you a link to set a new password.
        </Text>
        <View style={{ gap: space[4] }}>
          <Field label="Work email" value={email} onChange={setEmail} placeholder="name@company.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username" autoCorrect={false} autoFocus={!email} returnKeyType="send" onSubmitEditing={() => validEmail && void forgot()} />
          {error ? <Banner tone="danger" icon="alert-circle-outline" text={error} /> : null}
          <Button label="Send reset link" busy={busy} disabled={!validEmail} onPress={() => void forgot()} />
        </View>
      </>
    ) : (
      <>
        <Badge icon="mail-unread-outline" />
        <Text v="largeTitle" accessibilityRole="header">
          Check your email
        </Text>
        <Text v="subhead" tone="muted" style={{ marginTop: space[1], marginBottom: space[6] }}>
          {`If ${shown} has an account, a reset link is on its way. Open it on this phone or on a computer.`}
        </Text>
        <Button label="Back to sign in" variant="secondary" onPress={() => (setPassword(''), go('password'))} />
      </>
    )

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ flex: 1, paddingTop: insets.top + space[4], paddingHorizontal: layout.gutter, paddingBottom: insets.bottom + space[6] }}>
          <View style={{ height: 44, justifyContent: 'center', marginBottom: space[6] }}>
            {step !== 'password' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={12} onPress={() => (feel('pick'), setCode(''), go('password'))} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="chevron-back" size={22} color={c.text} />
              </Pressable>
            ) : null}
          </View>
          <View style={{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' }}>
            {step === 'password' ? (
              <Animated.View entering={FadeIn.duration(320)} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], marginBottom: space[10] }}>
                <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="document-text" size={24} color="#FFFFFF" />
                </View>
                <View>
                  <Text v="headline">Title CRM</Text>
                  <Text v="footnote" tone="muted">
                    Borassus Infotech
                  </Text>
                </View>
              </Animated.View>
            ) : null}
            <Animated.View key={`${step}-${method}`} entering={FadeInDown.duration(260)}>
              {body}
            </Animated.View>
          </View>
          <View style={{ marginTop: 'auto', paddingTop: space[8], gap: space[3], alignItems: 'center' }}>
            {source.demo && (step === 'password' || step === 'code') ? (
              <View style={{ backgroundColor: c.surfaceMuted, borderRadius: radius.card, paddingHorizontal: space[4], paddingVertical: space[3], maxWidth: layout.maxContentWidth, width: '100%' }}>
                <Text v="footnote" tone="secondary" style={{ textAlign: 'center' }}>
                  {step === 'password' ? 'Demo: staff@demo, lead@demo, hr@demo or admin@demo with any password.' : 'Demo: the code is 123456.'}
                </Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="lock-closed" size={12} color={c.textMuted} />
              <Text v="caption" tone="muted">
                {step === 'password' && !known ? "First day? Your admin's invite email has your link." : 'Encrypted connection · two-step sign-in'}
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
