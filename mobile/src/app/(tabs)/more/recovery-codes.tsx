import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, Share, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { useSession } from '@/auth/session'
import { FACTORS_KEY, source } from '@/data/hooks'
import type { SecondFactors } from '@/data/types'
import { radius, space, useTheme } from '@/theme'
import { feel } from '@/ui/haptics'
import { Button, Card, Icon, Loading, Screen, Text } from '@/ui/kit'
import { useStepUp } from '@/ui/stepup'

export default function RecoveryCodes() {
  const { c } = useTheme()
  const qc = useQueryClient()
  const { me } = useSession()
  const [f] = useState(() => qc.getQueryData<SecondFactors>(FACTORS_KEY))
  const [codes, setCodes] = useState<string[] | null>(null)
  const [saved, setSaved] = useState(false)
  const { guard, sheet } = useStepUp(!!f?.authenticator, () => router.back())

  useEffect(() => {
    void guard(async () => {
      const list = await source.newRecoveryCodes()
      qc.setQueryData<SecondFactors>(FACTORS_KEY, (old) => (old ? { ...old, recovery_codes_left: list.length } : old))
      setCodes(list)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- make the codes once when the page opens
  }, [])

  if (!codes) return <View style={{ flex: 1, backgroundColor: c.background }}><Loading />{sheet}</View>

  const share = () => {
    feel('press')
    void Share.share({ message: `Title CRM recovery codes${me?.email ? ` for ${me.email}` : ''}\nEach code works once.\n\n${codes.join('\n')}` })
  }

  return (
    <Screen>
      <Animated.View entering={FadeInDown.duration(260)} style={{ gap: space[4] }}>
        <View style={{ gap: 4 }}>
          <Text v="largeTitle">Your recovery codes</Text>
          <Text v="subhead" tone="secondary">
            If you lose your phone, sign in with your password and one of these. Each code works once. Any older codes stopped working just now.
          </Text>
        </View>
        <Card style={{ padding: space[2] }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {codes.map((x, i) => (
              <View key={x} style={{ width: '50%', padding: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: space[2], borderRadius: radius.control, backgroundColor: c.surfaceMuted }}>
                  <Text v="caption" tone="muted" style={{ width: 14, textAlign: 'right' }}>
                    {String(i + 1)}
                  </Text>
                  <Text v="code" selectable numberOfLines={1} style={{ flex: 1, fontSize: 13, letterSpacing: 0, color: c.text }}>
                    {x}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </Card>
        <Button label="Share or save" icon="share-outline" variant="secondary" onPress={share} />
        <Card style={{ gap: space[2] }}>
          {['Keep them somewhere safe, away from this phone.', 'A password manager or a printed copy both work.', 'Never share them with anyone, including staff.'].map((t) => (
            <View key={t} style={{ flexDirection: 'row', gap: space[2] }}>
              <Icon name="checkmark-circle-outline" size={18} color={c.textMuted} />
              <Text v="footnote" tone="secondary" style={{ flex: 1 }}>
                {t}
              </Text>
            </View>
          ))}
        </Card>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: saved }} onPress={() => (feel('pick'), setSaved(!saved))} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: space[2] }}>
          <Icon name={saved ? 'checkbox' : 'square-outline'} size={24} color={saved ? c.accent : c.borderStrong} />
          <Text v="callout">I have saved these codes</Text>
        </Pressable>
        <Button label="Done" disabled={!saved} onPress={() => (feel('done'), router.back())} />
      </Animated.View>
      {sheet}
    </Screen>
  )
}
