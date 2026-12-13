import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Alert, Switch, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { FACTORS_KEY, source } from '@/data/hooks'
import { radius, space, useTheme } from '@/theme'
import { feel } from '@/ui/haptics'
import { Button, Card, Failed, Icon, Loading, Screen, SectionHeader, Text, type IconName } from '@/ui/kit'
import { useStepUp } from '@/ui/stepup'

const CODES = 10

function Medal({ strong }: { strong: boolean }) {
  const { c } = useTheme()
  const fg = strong ? c.success : c.warning
  const bg = strong ? c.successSoft : c.warningSoft
  return (
    <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: fg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={strong ? 'shield-checkmark' : 'shield-half'} size={30} color="#FFFFFF" />
      </View>
    </View>
  )
}

function Tile({ icon, tone }: { icon: IconName; tone: 'accent' | 'success' | 'muted' }) {
  const { c } = useTheme()
  const [bg, fg] = tone === 'success' ? [c.successSoft, c.success] : tone === 'accent' ? [c.accentSoft, c.accent] : [c.surfaceMuted, c.textSecondary]
  return (
    <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={22} color={fg} />
    </View>
  )
}

function State({ on, text }: { on: boolean; text: string }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 26, borderRadius: radius.pill, backgroundColor: on ? c.successSoft : c.surfaceMuted }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: on ? c.success : c.textMuted }} />
      <Text v="caption" style={{ color: on ? c.successText : c.textSecondary }}>
        {text}
      </Text>
    </View>
  )
}

function Method({ icon, tone, title, text, state, children, delay }: { icon: IconName; tone: 'accent' | 'success' | 'muted'; title: string; text: string; state: ReactNode; children?: ReactNode; delay: number }) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(260)}>
      <Card style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <Tile icon={icon} tone={tone} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text v="headline">{title}</Text>
            <Text v="footnote" tone="secondary">
              {text}
            </Text>
          </View>
          {state}
        </View>
        {children}
      </Card>
    </Animated.View>
  )
}

function Dots({ left }: { left: number }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}>
      {Array.from({ length: CODES }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i < left ? c.accent : c.border }} />
      ))}
    </View>
  )
}

export default function TwoStep() {
  const { c } = useTheme()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: FACTORS_KEY, queryFn: () => source.secondFactors() })
  const f = q.data
  const [busy, setBusy] = useState(false)
  const { guard, sheet } = useStepUp(!!f?.authenticator)

  if (q.isPending) return <Loading />
  if (!f) return <Failed error={q.error} onRetry={() => void q.refetch()} />

  const app = f.authenticator
  const left = f.recovery_codes_left
  const strong = app && left > 0
  const turnOff = () =>
    Alert.alert('Turn off two-step sign-in?', 'You will sign in with your password only. Your authenticator app and recovery codes stop working, and we email you a notice.', [
      { text: 'Keep it on', style: 'cancel' },
      {
        text: 'Turn off',
        style: 'destructive',
        onPress: () =>
          void guard(async () => {
            setBusy(true)
            try {
              qc.setQueryData(FACTORS_KEY, await source.removeAuthenticator())
              feel('careful')
            } finally {
              setBusy(false)
            }
          }),
      },
    ])
  const flip = (on: boolean) => (feel('pick'), on ? router.push('/more/authenticator') : turnOff())
  const newCodes = () =>
    left
      ? Alert.alert('Make new recovery codes?', `Your ${left} unused codes stop working as soon as the new ones are made.`, [
          { text: 'Not now', style: 'cancel' },
          { text: 'Make new codes', onPress: () => router.push('/more/recovery-codes') },
        ])
      : router.push('/more/recovery-codes')

  return (
    <Screen>
      <Animated.View entering={FadeInDown.duration(280)}>
        <Card hero style={{ alignItems: 'center', gap: space[3], paddingVertical: space[6] }}>
          <Medal strong={strong} />
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text v="title" style={{ textAlign: 'center' }}>
              {strong ? 'Two-step sign-in is on' : app ? 'Almost there' : 'Two-step sign-in is off'}
            </Text>
            <Text v="subhead" tone="secondary" style={{ textAlign: 'center', maxWidth: 300 }}>
              {strong ? 'Signing in asks for your password and a code from your phone.' : app ? 'Save recovery codes so you can still get in if you lose your phone.' : 'You sign in with your password only. Turning it on is optional and adds a code from your phone.'}
            </Text>
          </View>
          <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: space[3], marginTop: space[2], paddingHorizontal: space[4], height: 60, borderRadius: radius.control, backgroundColor: c.surfaceMuted }}>
            <Icon name={app ? 'shield-checkmark-outline' : 'shield-outline'} size={22} color={app ? c.success : c.textSecondary} />
            <View style={{ flex: 1 }}>
              <Text v="headline">Two-step sign-in</Text>
              <Text v="caption" tone="secondary">
                {app ? 'On · password and a code' : 'Off · password only'}
              </Text>
            </View>
            <Switch value={app} onValueChange={flip} disabled={busy} trackColor={{ true: c.accent, false: c.border }} thumbColor="#FFFFFF" accessibilityLabel="Two-step sign-in" />
          </View>
          {app && !left ? <Button label="Save recovery codes" icon="key-outline" onPress={newCodes} style={{ alignSelf: 'stretch' }} /> : null}
        </Card>
      </Animated.View>
      {app ? (
        <>
          <SectionHeader label="Ways to verify" />
          <View style={{ gap: space[3] }}>
            <Method icon="phone-portrait-outline" tone="success" title="Authenticator app" text="Asked for after your password" state={<State on text="On" />} delay={60}>
              <Button label="Move to a new phone or app" icon="swap-horizontal-outline" variant="secondary" size="md" busy={busy} onPress={() => (feel('pick'), router.push('/more/authenticator'))} />
            </Method>
            <Method icon="mail-outline" tone="muted" title="Email code" text="A backup if your phone is not with you. We send it to your work email." state={<State on text="Backup" />} delay={120} />
            <Method icon="key-outline" tone={left ? 'success' : 'accent'} title="Recovery codes" text={left ? `${left} of ${CODES} left. Each works once if you lose your phone.` : 'One-time codes to get in if you lose your phone'} state={<State on={left > 0} text={left ? 'Saved' : 'None'} />} delay={180}>
              {left ? <Dots left={left} /> : null}
              <Button label={left ? 'Make new codes' : 'Make codes'} variant="secondary" size="md" onPress={newCodes} />
            </Method>
          </View>
        </>
      ) : (
        <>
          <SectionHeader label="When it is on" />
          <Animated.View entering={FadeInDown.delay(80).duration(260)}>
            <Card style={{ gap: space[3] }}>
              {(
                [
                  ['lock-closed-outline', 'You type your password as usual.'],
                  ['phone-portrait-outline', 'Then you enter a 6-digit code from an authenticator app on your phone.'],
                  ['key-outline', 'Recovery codes let you in if you lose that phone.'],
                ] as const
              ).map(([icon, t]) => (
                <View key={t} style={{ flexDirection: 'row', gap: space[3], alignItems: 'center' }}>
                  <Tile icon={icon} tone="muted" />
                  <Text v="callout" style={{ flex: 1 }}>
                    {t}
                  </Text>
                </View>
              ))}
              <Button label="Turn on two-step sign-in" icon="shield-checkmark-outline" onPress={() => flip(true)} />
            </Card>
          </Animated.View>
        </>
      )}
      <View style={{ flexDirection: 'row', gap: space[2], paddingHorizontal: space[1], marginTop: space[4] }}>
        <Icon name="mail-unread-outline" size={16} color={c.textMuted} />
        <Text v="footnote" tone="muted" style={{ flex: 1 }}>
          Every change here asks you to confirm it is you, and we email you a notice so you know if someone else tried.
        </Text>
      </View>
      {sheet}
    </Screen>
  )
}
