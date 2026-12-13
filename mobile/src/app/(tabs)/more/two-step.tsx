import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Linking, Platform, Pressable, Share, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { useSession } from '@/auth/session'
import { source } from '@/data/hooks'
import { needsStepUp } from '@/data/source'
import type { AuthenticatorSetup, SecondFactors, StepUpKind } from '@/data/types'
import { radius, space, useTheme } from '@/theme'
import { CODE_LENGTH, CodeBoxes } from '@/ui/code'
import { feel } from '@/ui/haptics'
import { Banner, Button, Card, Failed, Field, Icon, IconTile, Linger, ListRow, Loading, Screen, SectionHeader, Sheet, Text } from '@/ui/kit'

const KEY = ['second-factors']

const groups = (secret: string) => secret.replace(/\s/g, '').match(/.{1,4}/g)?.join(' ') ?? secret

function Tag({ on, text }: { on: boolean; text: string }) {
  const { c } = useTheme()
  return (
    <View style={{ paddingHorizontal: 10, height: 26, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: on ? c.successSoft : c.surfaceMuted }}>
      <Text v="caption" style={{ color: on ? c.success : c.textSecondary }}>
        {text}
      </Text>
    </View>
  )
}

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
    <Sheet open onClose={onClose} title="Confirm it's you" subtitle={kind === 'totp' ? 'Enter the 6-digit code from your authenticator app. You stay confirmed for 5 minutes.' : kind === 'password' ? 'Enter your password. You stay confirmed for 5 minutes.' : 'Enter one of your saved recovery codes. It is used up after this.'}>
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

function SetupSheet({ setup, replacing, onClose, onDone }: { setup: AuthenticatorSetup; replacing: boolean; onClose: () => void; onDone: (f: SecondFactors) => void }) {
  const { c } = useTheme()
  const [step, setStep] = useState<1 | 2>(1)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const open = async () => {
    feel('press')
    try {
      await Linking.openURL(setup.uri)
    } catch {
      Alert.alert('No authenticator app found', 'Install one such as Google Authenticator, Microsoft Authenticator or 1Password, then come back. You can also type the key shown here.')
    }
  }
  const confirm = async (v: string) => {
    setBusy(true)
    setError(null)
    try {
      const f = await source.confirmAuthenticator(v)
      feel('done')
      onDone(f)
    } catch (e) {
      feel('failed')
      setCode('')
      setError(e instanceof Error ? e.message : 'That code did not match. Try the newest code in the app.')
    } finally {
      setBusy(false)
    }
  }
  return step === 1 ? (
    <Sheet open onClose={onClose} title={replacing ? 'Move to a new authenticator' : 'Add your authenticator app'} subtitle={replacing ? 'Your old app keeps working until the new one is confirmed.' : 'Step 1 of 2. Add Title CRM to an app like Google Authenticator, Microsoft Authenticator or 1Password.'}>
      {Platform.OS !== 'web' ? <Button label="Open authenticator app" icon="open-outline" onPress={() => void open()} /> : null}
      <View style={{ flexDirection: 'row', gap: space[4], alignItems: 'center' }}>
        <View style={{ padding: space[2], borderRadius: 12, backgroundColor: '#FFFFFF' }}>
          <SvgXml xml={setup.qr_svg} width={112} height={112} />
        </View>
        <View style={{ flex: 1, gap: space[1] }}>
          <Text v="footnote" tone="secondary">
            Using another phone? Scan this code with it.
          </Text>
          <Text v="footnote" tone="muted" style={{ marginTop: space[2] }}>
            Or type this key
          </Text>
          <Text v="code" selectable style={{ fontSize: 15, letterSpacing: 1, color: c.text }}>
            {groups(setup.secret)}
          </Text>
        </View>
      </View>
      <Button label="I've added it" variant="secondary" onPress={() => (feel('pick'), setStep(2))} />
    </Sheet>
  ) : (
    <Sheet open onClose={onClose} title="Enter the code it shows" subtitle="Step 2 of 2. Type the 6-digit code your authenticator app shows for Title CRM.">
      <CodeBoxes value={code} onChange={(v) => (setCode(v), error && setError(null))} onComplete={(v) => void confirm(v)} disabled={busy} invalid={!!error} />
      {error ? <Banner tone="danger" icon="alert-circle-outline" text={error} /> : null}
      <Button label="Turn on" busy={busy} disabled={code.length < CODE_LENGTH} onPress={() => void confirm(code)} />
      <Link label="Back to the key" onPress={() => (setStep(1), setCode(''), setError(null))} />
    </Sheet>
  )
}

function CodesSheet({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  const { c } = useTheme()
  const { me } = useSession()
  const share = () => void Share.share({ message: `Title CRM recovery codes${me?.email ? ` for ${me.email}` : ''}. Each works once.\n\n${codes.join('\n')}` })
  return (
    <Sheet open onClose={onClose} title="Save your recovery codes" subtitle="Use one if you lose your phone. Each code works once. Your old codes stopped working just now.">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', padding: space[3], borderRadius: radius.card, backgroundColor: c.surfaceMuted }}>
        {codes.map((x) => (
          <Text key={x} v="code" selectable style={{ width: '50%', paddingVertical: 6, fontSize: 15, textAlign: 'center', color: c.text }}>
            {x}
          </Text>
        ))}
      </View>
      <Button label="Share or save" icon="share-outline" variant="secondary" onPress={share} />
      <Button label="I've saved them" onPress={() => (feel('done'), onClose())} />
    </Sheet>
  )
}

type Open = { kind: 'stepup'; retry: () => void } | { kind: 'setup'; setup: AuthenticatorSetup } | { kind: 'codes'; codes: string[] } | { kind: 'manage' } | null

export default function TwoStep() {
  const { c } = useTheme()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: KEY, queryFn: () => source.secondFactors() })
  const [open, setOpen] = useState<Open>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const f = q.data
  const save = (next: SecondFactors) => qc.setQueryData(KEY, next)

  const guarded = async (name: string, run: () => Promise<void>) => {
    setBusy(name)
    try {
      await run()
    } catch (e) {
      if (needsStepUp(e)) setOpen({ kind: 'stepup', retry: () => void guarded(name, run) })
      else {
        feel('failed')
        Alert.alert('That did not work', e instanceof Error ? e.message : 'Try again in a moment.')
      }
    } finally {
      setBusy(null)
    }
  }

  const setUp = () => guarded('setup', async () => setOpen({ kind: 'setup', setup: await source.startAuthenticator() }))
  const codes = () => guarded('codes', async () => {
    const list = await source.newRecoveryCodes()
    save({ ...f!, recovery_codes_left: list.length })
    setOpen({ kind: 'codes', codes: list })
  })
  const remove = () =>
    Alert.alert('Remove the authenticator?', 'You will sign in with a code sent to your email instead.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void guarded('remove', async () => (save(await source.removeAuthenticator()), feel('careful'))) },
    ])

  if (q.isPending) return <Loading />
  if (!f) return <Failed error={q.error} onRetry={() => void q.refetch()} />

  return (
    <Screen>
      <Card hero style={{ gap: space[2] }}>
        <IconTile name="shield-checkmark-outline" tone={c.accent} />
        <Text v="headline" style={{ marginTop: space[1] }}>
          {f.authenticator ? 'Your account has extra protection' : 'Add an authenticator app'}
        </Text>
        <Text v="subhead" tone="secondary">
          {f.authenticator ? 'After your password, Title CRM asks for a code from your authenticator app. It works even with no signal.' : 'After your password, Title CRM asks for a second check. An authenticator app is faster than waiting for an email and works with no signal.'}
        </Text>
        {!f.authenticator ? <Button label="Set up authenticator app" icon="add" busy={busy === 'setup'} onPress={() => void setUp()} style={{ marginTop: space[2] }} /> : null}
      </Card>
      <SectionHeader label="Ways to verify" />
      <Card flush>
        <ListRow title="Authenticator app" subtitle={f.authenticator ? 'Codes from the app on your phone' : 'Not set up'} leading={<IconTile name="phone-portrait-outline" />} trailing={<Tag on={f.authenticator} text={f.authenticator ? 'On' : 'Off'} />} onPress={() => (f.authenticator ? setOpen({ kind: 'manage' }) : void setUp())} />
        <ListRow title="Email code" subtitle="A code sent to your work email" leading={<IconTile name="mail-outline" />} trailing={<Tag on text="On" />} />
        <ListRow title="Recovery codes" subtitle={f.recovery_codes_left ? `${f.recovery_codes_left} left. Use one if you lose your phone.` : 'None saved yet'} leading={<IconTile name="key-outline" />} trailing={<Text v="subhead" style={{ fontWeight: '600', color: c.accent }}>{f.recovery_codes_left ? 'New codes' : 'Make codes'}</Text>} onPress={() => void codes()} last />
      </Card>
      <View style={{ flexDirection: 'row', gap: space[2], paddingHorizontal: space[1], marginTop: space[3] }}>
        <Icon name="information-circle-outline" size={16} color={c.textMuted} />
        <Text v="footnote" tone="muted" style={{ flex: 1 }}>
          Changes here ask you to confirm it is you, and we email you a notice each time.
        </Text>
      </View>
      <Sheet open={open?.kind === 'manage'} onClose={() => setOpen(null)} title="Authenticator app">
        <Card flush>
          <ListRow compact title="Move to a new phone or app" leading={<Icon name="swap-horizontal-outline" color={c.textSecondary} />} onPress={() => (setOpen(null), void setUp())} />
          <ListRow compact title="Remove authenticator" danger leading={<Icon name="trash-outline" color={c.danger} />} onPress={() => (setOpen(null), remove())} last />
        </Card>
        <Button label="Not now" variant="ghost" onPress={() => setOpen(null)} />
      </Sheet>
      <Linger>{open?.kind === 'stepup' ? <StepUpSheet hasApp={f.authenticator} onClose={() => setOpen(null)} onDone={() => { const r = open.retry; setOpen(null); r() }} /> : null}</Linger>
      <Linger>
        {open?.kind === 'setup' ? (
          <SetupSheet
            setup={open.setup}
            replacing={f.authenticator}
            onClose={() => setOpen(null)}
            onDone={(next) => {
              const had = f.recovery_codes_left
              save(next)
              setOpen(null)
              if (!had) void codes()
            }}
          />
        ) : null}
      </Linger>
      <Linger>{open?.kind === 'codes' ? <CodesSheet codes={open.codes} onClose={() => setOpen(null)} /> : null}</Linger>
    </Screen>
  )
}
