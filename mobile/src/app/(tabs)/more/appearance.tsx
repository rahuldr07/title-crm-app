import * as Haptics from 'expo-haptics'
import { Pressable, View } from 'react-native'
import { PALETTES, radius, space, useTheme, type ThemeChoice, type ThemeName } from '@/theme'
import { Card, Icon, ListRow, Screen, SectionHeader, Text } from '@/ui/kit'

const NAMES = Object.keys(PALETTES) as ThemeName[]

function Swatch({ name, on, onPress }: { name: ThemeName; on: boolean; onPress: () => void }) {
  const { c } = useTheme()
  const p = PALETTES[name].c
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={PALETTES[name].label} onPress={onPress} style={{ flexBasis: '47%', flexGrow: 1, gap: space[2] }}>
      <View style={{ borderRadius: radius.card, borderWidth: on ? 2 : 1, borderColor: on ? c.text : c.border, padding: on ? 3 : 4 }}>
        <View style={{ height: 132, borderRadius: radius.card - 4, backgroundColor: p.background, padding: space[3], gap: 8, overflow: 'hidden' }}>
          <View style={{ height: 20, width: '58%', borderRadius: 10, backgroundColor: p.surface, paddingHorizontal: 8, justifyContent: 'center', gap: 3 }}>
            <View style={{ height: 4, width: '60%', borderRadius: 2, backgroundColor: p.text, opacity: 0.85 }} />
            <View style={{ height: 3, width: '40%', borderRadius: 2, backgroundColor: p.accent }} />
          </View>
          <View style={{ backgroundColor: p.surface, borderRadius: 12, padding: 8, gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: p.stage.search.solid }} />
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: p.stage.searchQc.solid }} />
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: p.stage.typing.solid }} />
              <View style={{ flex: 1 }} />
              <View style={{ height: 6, width: 22, borderRadius: 3, backgroundColor: p.danger }} />
            </View>
            <View style={{ height: 6, width: '80%', borderRadius: 3, backgroundColor: p.textMuted, opacity: 0.5 }} />
          </View>
          <View style={{ height: 22, borderRadius: 11, backgroundColor: p.primary }} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[1], paddingHorizontal: space[1] }}>
        <Text v="subhead" style={{ fontWeight: '600', flex: 1 }}>
          {PALETTES[name].label}
        </Text>
        {on ? <Icon name="checkmark-circle" size={18} color={c.text} /> : null}
      </View>
      <Text v="footnote" tone="muted" style={{ paddingHorizontal: space[1], marginTop: -space[2] }}>
        {PALETTES[name].blurb}
      </Text>
    </Pressable>
  )
}

export default function Appearance() {
  const { c, choice, choose } = useTheme()
  const pick = (t: ThemeChoice) => {
    void Haptics.selectionAsync()
    choose(t)
  }
  return (
    <Screen>
      <Card flush>
        <ListRow
          title="Match my phone"
          subtitle="Ink in light mode, Duet in dark mode"
          leading={<Icon name="phone-portrait-outline" color={c.textSecondary} />}
          trailing={choice === 'system' ? <Icon name="checkmark-circle" size={20} color={c.text} /> : null}
          onPress={() => pick('system')}
          last
        />
      </Card>
      <SectionHeader label="Themes" />
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[4] }}>
        {NAMES.map((n) => (
          <Swatch key={n} name={n} on={choice === n} onPress={() => pick(n)} />
        ))}
      </View>
    </Screen>
  )
}
