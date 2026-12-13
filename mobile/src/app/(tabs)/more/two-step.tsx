import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Alert, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { FACTORS_KEY, source } from '@/data/hooks'
import { radius, space, useTheme } from '@/theme'
import { feel } from '@/ui/haptics'
import { Button, Card, Failed, Icon, Loading, Screen, SectionHeader, Sheet, Text, type IconName } from '@/ui/kit'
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

function Meter({ parts }: { parts: [string, boolean][] }) {
  const { c } = useTheme()
  return (
    <View style={{ gap: space[2], alignSelf: 'stretch' }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {parts.map(([k, on]) => (
          <View key={k} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: on ? c.success : c.border }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {parts.map(([k, on]) => (
          <View key={k} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
            <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={14} color={on ? c.success : c.textMuted} />
            <Text v="caption" tone={on ? 'secondary' : 'muted'}>
              {k}
            </Text>
          </View>
        ))}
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
  const [manage, setManage] = useState(false)
  const [busy, setBusy] = useState(false)
  const { guard, sheet } = useStepUp(!!f?.authenticator)

  if (q.isPending) return <Loading />
  if (!f) return <Failed error={q.error} onRetry={() => void q.refetch()} />

  const app = f.authenticator
  const left = f.recovery_codes_left
  const strong = app && left > 0
  const remove = () =>
    Alert.alert('Remove the authenticator?', 'You will sign in with a code sent to your work email instead. We email you a notice.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Remove',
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
              {strong ? 'Strong protection' : app ? 'Almost there' : 'Make your sign-in stronger'}
            </Text>
            <Text v="subhead" tone="secondary" style={{ textAlign: 'center', maxWidth: 300 }}>
              {strong ? 'Signing in needs your password and a code from your phone.' : app ? 'Save recovery codes so you can still get in if you lose your phone.' : 'An authenticator app gives you a code in a second, even with no signal.'}
            </Text>
          </View>
          <Meter parts={[['Password', true], ['Authenticator', app], ['Backup codes', left > 0]]} />
          {!app ? (
            <Button label="Set up authenticator app" icon="add" onPress={() => (feel('press'), router.push('/more/authenticator'))} style={{ alignSelf: 'stretch', marginTop: space[2] }} />
          ) : !left ? (
            <Button label="Save recovery codes" icon="key-outline" onPress={newCodes} style={{ alignSelf: 'stretch', marginTop: space[2] }} />
          ) : null}
        </Card>
      </Animated.View>
      <SectionHeader label="Ways to verify" />
      <View style={{ gap: space[3] }}>
        <Method icon="phone-portrait-outline" tone={app ? 'success' : 'accent'} title="Authenticator app" text={app ? 'Codes from the app on your phone' : 'Google Authenticator, Microsoft Authenticator, 1Password and others'} state={<State on={app} text={app ? 'On' : 'Off'} />} delay={60}>
          {app ? <Button label="Manage" variant="secondary" size="md" busy={busy} onPress={() => (feel('pick'), setManage(true))} /> : null}
        </Method>
        <Method icon="mail-outline" tone="muted" title="Email code" text="A code sent to your work email. Always available." state={<State on text="On" />} delay={120} />
        <Method icon="key-outline" tone={left ? 'success' : 'accent'} title="Recovery codes" text={left ? `${left} of ${CODES} left. Each works once if you lose your phone.` : 'One-time codes to get in if you lose your phone'} state={<State on={left > 0} text={left ? 'Saved' : 'None'} />} delay={180}>
          {left ? <Dots left={left} /> : null}
          {left || !app ? <Button label={left ? 'Make new codes' : 'Make codes'} variant="secondary" size="md" onPress={newCodes} /> : null}
        </Method>
      </View>
      <View style={{ flexDirection: 'row', gap: space[2], paddingHorizontal: space[1], marginTop: space[4] }}>
        <Icon name="mail-unread-outline" size={16} color={c.textMuted} />
        <Text v="footnote" tone="muted" style={{ flex: 1 }}>
          Every change here asks you to confirm it is you, and we email you a notice so you know if someone else tried.
        </Text>
      </View>
      <Sheet open={manage} onClose={() => setManage(false)} title="Authenticator app" subtitle="It is on. Signing in asks for its 6-digit code.">
        <Button label="Move to a new phone or app" icon="swap-horizontal-outline" variant="secondary" onPress={() => (setManage(false), router.push('/more/authenticator'))} />
        <Button label="Remove authenticator" icon="trash-outline" variant="ghost" onPress={() => (setManage(false), remove())} />
      </Sheet>
      {sheet}
    </Screen>
  )
}
