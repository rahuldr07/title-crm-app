import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, Linking, Platform, Pressable, Share, View } from 'react-native'
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated'
import { SvgXml } from 'react-native-svg'
import { FACTORS_KEY, source } from '@/data/hooks'
import type { AuthenticatorSetup, SecondFactors } from '@/data/types'
import { radius, space, useTheme } from '@/theme'
import { CODE_LENGTH, CodeBoxes } from '@/ui/code'
import { feel } from '@/ui/haptics'
import { Banner, Button, Card, Icon, Loading, Screen, Text } from '@/ui/kit'
import { useStepUp } from '@/ui/stepup'

const STEPS = ['Add', 'Verify', 'Done'] as const
const APPS = ['Google Authenticator', 'Microsoft Authenticator', '1Password']
const groups = (secret: string) => secret.replace(/\s/g, '').match(/.{1,4}/g)?.join(' ') ?? secret

function Progress({ at }: { at: number }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', gap: space[2], marginBottom: space[5] }}>
      {STEPS.map((s, i) => (
        <View key={s} style={{ flex: 1, gap: 6 }}>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= at ? c.accent : c.border }} />
          <Text v="caption" tone={i === at ? undefined : 'muted'} style={{ fontWeight: i === at ? '600' : '500' }}>
            {`${i + 1}. ${s}`}
          </Text>
        </View>
      ))}
    </View>
  )
}

function Point({ n, text }: { n: number; text: string }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', gap: space[3], alignItems: 'flex-start' }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Text v="caption" style={{ color: c.accent }}>
          {String(n)}
        </Text>
      </View>
      <Text v="callout" style={{ flex: 1, paddingTop: 1 }}>
        {text}
      </Text>
    </View>
  )
}

export default function AuthenticatorSetupPage() {
  const { c } = useTheme()
  const qc = useQueryClient()
  const [had] = useState(() => qc.getQueryData<SecondFactors>(FACTORS_KEY))
  const replacing = !!had?.authenticator
  const [setup, setSetup] = useState<AuthenticatorSetup | null>(null)
  const [at, setAt] = useState(0)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { guard, sheet } = useStepUp(replacing, () => router.back())

  useEffect(() => {
    void guard(async () => setSetup(await source.startAuthenticator()))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start once when the page opens
  }, [])

  const open = async () => {
    feel('press')
    try {
      await Linking.openURL(setup!.uri)
    } catch {
      Alert.alert('No authenticator app found', `Install one such as ${APPS.join(', ')}, then come back. You can also type the key shown here.`)
    }
  }
  const confirm = async (v: string) => {
    setBusy(true)
    setError(null)
    try {
      qc.setQueryData(FACTORS_KEY, await source.confirmAuthenticator(v))
      feel('done')
      setAt(2)
    } catch (e) {
      feel('failed')
      setCode('')
      setError(e instanceof Error ? e.message : 'That code did not match. Try the newest code in the app.')
    } finally {
      setBusy(false)
    }
  }

  if (!setup) return <View style={{ flex: 1, backgroundColor: c.background }}><Loading />{sheet}</View>

  return (
    <Screen>
      <Progress at={at} />
      {at === 0 ? (
        <Animated.View key="add" entering={FadeIn.duration(240)} style={{ gap: space[4] }}>
          <View style={{ gap: 4 }}>
            <Text v="largeTitle">{replacing ? 'Move to a new app' : 'Add Title CRM to your app'}</Text>
            <Text v="subhead" tone="secondary">
              {replacing ? 'Your old app keeps working until you confirm the new one.' : `Any authenticator app works, such as ${APPS.join(', ')}.`}
            </Text>
          </View>
          {Platform.OS !== 'web' ? (
            <Card style={{ gap: space[3] }}>
              <Point n={1} text="Tap the button below. Your authenticator app opens and adds Title CRM." />
              <Point n={2} text="Come back here and tap Next." />
              <Button label="Open authenticator app" icon="open-outline" onPress={() => void open()} />
            </Card>
          ) : null}
          <Card style={{ alignItems: 'center', gap: space[3] }}>
            <Text v="footnote" tone="secondary" style={{ alignSelf: 'flex-start', fontWeight: '600' }}>
              {Platform.OS !== 'web' ? 'App on another phone? Scan this' : 'Scan this with your authenticator app'}
            </Text>
            <View style={{ padding: space[3], borderRadius: 16, backgroundColor: '#FFFFFF' }}>
              <SvgXml xml={setup.qr_svg} width={176} height={176} />
            </View>
            <View style={{ alignSelf: 'stretch', height: 1, backgroundColor: c.border, marginVertical: space[1] }} />
            <Text v="footnote" tone="secondary" style={{ alignSelf: 'flex-start', fontWeight: '600' }}>
              Or type this key
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Share the setup key" onPress={() => void Share.share({ message: setup.secret })} style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space[4], height: 52, borderRadius: radius.control, backgroundColor: c.surfaceMuted }}>
              <Text v="code" selectable style={{ fontSize: 17, letterSpacing: 1.5, color: c.text }}>
                {groups(setup.secret)}
              </Text>
              <Icon name="share-outline" size={20} color={c.accent} />
            </Pressable>
          </Card>
          <Button label="Next" onPress={() => (feel('pick'), setAt(1))} />
        </Animated.View>
      ) : at === 1 ? (
        <Animated.View key="verify" entering={FadeInDown.duration(260)} style={{ gap: space[4] }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="keypad-outline" size={26} color={c.accent} />
          </View>
          <View style={{ gap: 4 }}>
            <Text v="largeTitle">Enter the code</Text>
            <Text v="subhead" tone="secondary">
              Type the 6-digit code your app now shows for Title CRM. It changes every 30 seconds.
            </Text>
          </View>
          <CodeBoxes value={code} onChange={(v) => (setCode(v), error && setError(null))} onComplete={(v) => void confirm(v)} disabled={busy} invalid={!!error} />
          {error ? <Banner tone="danger" icon="alert-circle-outline" text={error} /> : null}
          <Button label={busy ? 'Checking…' : 'Turn on'} busy={busy} disabled={code.length < CODE_LENGTH} onPress={() => void confirm(code)} />
          <Button label="Back to the key" variant="ghost" onPress={() => (setAt(0), setCode(''), setError(null))} />
        </Animated.View>
      ) : (
        <View style={{ alignItems: 'center', gap: space[4], paddingTop: space[6] }}>
          <Animated.View entering={ZoomIn.springify().damping(14)} style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: c.successSoft, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: c.success, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="checkmark" size={38} color="#FFFFFF" />
            </View>
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(150).duration(260)} style={{ alignItems: 'center', gap: 4 }}>
            <Text v="largeTitle" style={{ textAlign: 'center' }}>
              {replacing ? 'New app is on' : 'Authenticator is on'}
            </Text>
            <Text v="subhead" tone="secondary" style={{ textAlign: 'center', maxWidth: 300 }}>
              {replacing ? 'Your old app stopped working. Next time you sign in, use the code from the new one.' : 'Next time you sign in, Title CRM asks for the code from your app.'}
            </Text>
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(260).duration(260)} style={{ alignSelf: 'stretch', gap: space[3], marginTop: space[4] }}>
            {had?.recovery_codes_left ? null : (
              <Card style={{ flexDirection: 'row', gap: space[3], alignItems: 'center' }}>
                <Icon name="key-outline" size={22} color={c.warning} />
                <Text v="footnote" tone="secondary" style={{ flex: 1 }}>
                  Save recovery codes now. They let you in if you lose this phone.
                </Text>
              </Card>
            )}
            {had?.recovery_codes_left ? (
              <Button label="Done" onPress={() => router.back()} />
            ) : (
              <>
                <Button label="Save recovery codes" icon="key-outline" onPress={() => router.replace('/more/recovery-codes')} />
                <Button label="Later" variant="ghost" onPress={() => router.back()} />
              </>
            )}
          </Animated.View>
        </View>
      )}
      {sheet}
    </Screen>
  )
}
