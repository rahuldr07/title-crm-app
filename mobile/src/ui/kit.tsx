import { Ionicons } from '@expo/vector-icons'
import { type ComponentProps, type ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text as RNText,
  TextInput,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler'
import Reanimated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { familyFor, layout, opacity, radius, space, type, useTheme, type StageTone } from '@/theme'
import { useMenu } from '@/ui/menu'
import { feel } from '@/ui/haptics'

export type IconName = ComponentProps<typeof Ionicons>['name']

type Variant = keyof typeof type

export function Text({ v = 'body', tone, style, ...rest }: TextProps & { v?: Variant; tone?: 'muted' | 'secondary' | 'primary' | 'danger' | 'warning' | 'success' }) {
  const { c } = useTheme()
  const color =
    tone === 'muted'
      ? c.textMuted
      : tone === 'secondary'
        ? c.textSecondary
        : tone === 'primary'
          ? c.primary
          : tone === 'danger'
            ? c.dangerText
            : tone === 'warning'
              ? c.warningText
              : tone === 'success'
                ? c.successText
                : c.text
  return <RNText {...rest} style={fontStyle([type[v] as TextStyle, { color }, style])} />
}

export function fontStyle(style: StyleProp<TextStyle>): TextStyle {
  const flat = StyleSheet.flatten(style) ?? {}
  return { ...flat, fontFamily: familyFor(flat.fontWeight), fontWeight: 'normal' }
}

export function Txt({ style, ...rest }: TextProps) {
  return <RNText {...rest} style={fontStyle(style)} />
}

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { c } = useTheme()
  return <Ionicons name={name} size={size} color={color ?? c.textMuted} />
}

const PressBase = Reanimated.createAnimatedComponent(Pressable)

export function Press({ scaleTo = 0.97, dim, style, pressedStyle, onPressIn, onPressOut, disabled, ...rest }: Omit<ComponentProps<typeof Pressable>, 'style'> & { scaleTo?: number; dim?: number; style?: StyleProp<ViewStyle>; pressedStyle?: StyleProp<ViewStyle> }) {
  const still = useReducedMotion()
  const down = useSharedValue(0)
  const moved = useAnimatedStyle(() => (dim ? { opacity: 1 - down.get() * (1 - dim), transform: [{ scale: 1 - down.get() * (1 - scaleTo) }] } : { transform: [{ scale: 1 - down.get() * (1 - scaleTo) }] }))
  const [held, setHeld] = useState(false)
  return (
    <PressBase
      {...rest}
      disabled={disabled}
      unstable_pressDelay={40}
      onPressIn={(e) => {
        if (pressedStyle) setHeld(true)
        down.set(still ? 1 : withTiming(1, { duration: 90, easing: Easing.out(Easing.quad) }))
        onPressIn?.(e)
      }}
      onPressOut={(e) => {
        if (pressedStyle) setHeld(false)
        down.set(still ? 0 : withSpring(0, { damping: 15, stiffness: 340, mass: 0.6 }))
        onPressOut?.(e)
      }}
      style={[style, held ? pressedStyle : null, moved]}
    />
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'dangerQuiet'

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  icon,
  busy,
  disabled,
  reason,
  style,
}: {
  label: string
  onPress?: () => void
  variant?: ButtonVariant
  size?: 'lg' | 'md' | 'sm'
  icon?: IconName
  busy?: boolean
  disabled?: boolean
  reason?: string | null
  style?: StyleProp<ViewStyle>
}) {
  const { c } = useTheme()
  const fill: Record<ButtonVariant, [string, string]> = {
    primary: [c.primary, c.textOnPrimary],
    secondary: [c.surfaceMuted, c.text],
    outline: [c.surfaceMuted, c.text],
    ghost: ['transparent', c.text],
    danger: [c.danger, c.textOnDanger],
    dangerQuiet: [c.dangerSoft, c.dangerText],
  }
  const [bg, fg] = fill[variant]
  const height = size === 'lg' ? 52 : size === 'md' ? 44 : 36
  const off = disabled || busy
  return (
    <View style={style}>
      <Press
        accessibilityRole="button"
        accessibilityState={{ disabled: !!off, busy: !!busy }}
        disabled={off}
        hitSlop={size === 'sm' ? 4 : 0}
        onPress={() => {
          if (variant === 'primary') feel('press')
          onPress?.()
        }}
        scaleTo={0.96}
        style={{
          height,
          borderRadius: radius.control,
          backgroundColor: bg,
          paddingHorizontal: size === 'sm' ? space[3] : space[5],
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space[2],
          opacity: disabled ? opacity.disabled : 1,
        }}
        dim={disabled ? undefined : opacity.pressed}
      >
        {busy ? (
          <ActivityIndicator color={fg} />
        ) : (
          <>
            {icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
            <Txt style={[(size === 'sm' ? { ...type.subhead, fontWeight: '600' } : type.button) as TextStyle, { color: fg }]}>{label}</Txt>
          </>
        )}
      </Press>
      {disabled && reason ? (
        <Text v="footnote" tone="muted" style={{ marginTop: space[1] }}>
          {reason}
        </Text>
      ) : null}
    </View>
  )
}

export function Card({ children, style, tinted, flush, hero }: { children: ReactNode; style?: StyleProp<ViewStyle>; tinted?: boolean; flush?: boolean; hero?: boolean }) {
  const { c, shadow } = useTheme()
  return (
    <View
      style={[
        {
          backgroundColor: tinted ? c.surfaceMuted : c.surface,
          borderRadius: radius.card,
          borderWidth: 0,
          borderColor: c.border,
          padding: flush ? 0 : hero ? layout.heroPad : layout.cardPad,
          overflow: flush ? 'hidden' : 'visible',
        },
        tinted ? null : shadow.card,
        style,
      ]}
    >
      {children}
    </View>
  )
}

export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  chevron,
  onPress,
  last,
  compact,
  danger,
}: {
  title: string
  subtitle?: string | null
  leading?: ReactNode
  trailing?: ReactNode
  chevron?: boolean
  onPress?: () => void
  last?: boolean
  compact?: boolean
  danger?: boolean
}) {
  const { c } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: compact ? layout.rowHeightCompact : subtitle ? layout.rowHeightAvatar : layout.rowHeight, paddingLeft: space[4], gap: space[3] }}>
        {leading}
        <View style={{ flex: 1, paddingVertical: space[3], paddingRight: space[4], borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border, flexDirection: 'row', alignItems: 'center', gap: space[3], alignSelf: 'stretch' }}>
          <View style={{ flex: 1, justifyContent: 'center', gap: 1 }}>
            <Text v="body" numberOfLines={1} style={danger ? { color: c.dangerText } : { fontWeight: '500' }}>
              {title}
            </Text>
            {subtitle ? (
              <Text v="footnote" tone="muted" numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {trailing}
          {chevron ? <Icon name="chevron-forward" size={16} color={c.borderStrong} /> : null}
        </View>
      </View>
    </Pressable>
  )
}

export function IconTile({ name, tone }: { name: IconName; tone?: string }) {
  const { c } = useTheme()
  return (
    <View style={{ width: 28, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={22} color={tone ?? c.accent} />
    </View>
  )
}

export function Pill({ label, tone, dot }: { label: string; tone: StageTone | 'success' | 'warning' | 'danger' | 'info' | 'neutral'; dot?: boolean }) {
  const { c } = useTheme()
  const [bg, fg, solid] =
    tone === 'success'
      ? [c.successSoft, c.successText, c.success]
      : tone === 'warning'
        ? [c.warningSoft, c.warningText, c.warning]
        : tone === 'danger'
          ? [c.dangerSoft, c.dangerText, c.danger]
          : tone === 'info' || tone === 'neutral'
            ? [c.surfaceMuted, c.textSecondary, c.borderStrong]
            : [c.stage[tone].soft, c.stage[tone].text, c.stage[tone].solid]
  return (
    <View style={{ height: 24, borderRadius: radius.chip, paddingHorizontal: 9, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}>
      {dot ? <View style={{ width: 6, height: 6, borderRadius: radius.dot, backgroundColor: solid }} /> : null}
      <Txt maxFontSizeMultiplier={1.3} style={[type.caption as TextStyle, { color: fg, fontWeight: '600' }]}>
        {label}
      </Txt>
    </View>
  )
}

export function SectionHeader({ label, count, action, onAction }: { label: string; count?: number; action?: string; onAction?: () => void }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', minHeight: 32, marginTop: 20, paddingBottom: 8, paddingHorizontal: 2 }}>
      <Text v="label" tone="secondary" style={{ flex: 1 }}>
        {label}
        {count !== undefined ? <Text v="label" tone="muted" style={{ fontWeight: '400' }}>{`  ${count}`}</Text> : null}
      </Text>
      {action ? (
        <Pressable hitSlop={10} onPress={onAction} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
            {action}
          </Text>
          <Icon name="chevron-forward" size={13} color={c.textMuted} />
        </Pressable>
      ) : null}
    </View>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  const { c, shadow, dark } = useTheme()
  const still = useReducedMotion()
  const [wide, setWide] = useState(0)
  const at = Math.max(0, options.findIndex(([k]) => k === value))
  const step = wide ? (wide - 8) / options.length : 0
  const x = useSharedValue(at * step)
  const [seen, setSeen] = useState({ at, step })
  if (seen.at !== at || seen.step !== step) {
    setSeen({ at, step })
    x.set(still || seen.step !== step ? at * step : withSpring(at * step, { damping: 26, stiffness: 320, mass: 0.8 }))
  }
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }))
  return (
    <View accessibilityRole="tablist" onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={{ height: 44, backgroundColor: dark ? c.surface : c.surfaceMuted, borderRadius: radius.pill, padding: 4, flexDirection: 'row' }}>
      {step ? <Reanimated.View pointerEvents="none" style={[{ position: 'absolute', top: 4, bottom: 4, left: 4, width: step, borderRadius: radius.pill, backgroundColor: dark ? c.background : c.surface, borderWidth: dark ? 1 : 0, borderColor: c.border }, dark ? null : shadow.card, thumb]} /> : null}
      {options.map(([k, label]) => {
        const on = k === value
        return (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return
              feel('pick')
              onChange(k)
            }}
            style={{ flex: 1, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on && !step ? (dark ? c.background : c.surface) : 'transparent' }}
          >
            <Text v="footnote" tone={on ? undefined : 'secondary'} style={{ fontWeight: on ? '600' : '500' }} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function FilterChip({ label, on, count, onPress, icon }: { label: string; on: boolean; count?: number; onPress: () => void; tone?: StageTone; icon?: IconName }) {
  const { c, shadow, dark } = useTheme()
  const bg = on ? c.text : c.surface
  const fg = on ? c.surface : c.text
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      scaleTo={0.94}
      onPress={() => {
        feel('pick')
        onPress()
      }}
      style={[{ height: 36, borderRadius: radius.chip, paddingHorizontal: 14, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: dark && !on ? 1 : 0, borderColor: c.border }, on ? null : shadow.card]}
    >
      {icon ? <Ionicons name={icon} size={15} color={fg} /> : null}
      <Txt style={[type.footnote as TextStyle, { color: fg, fontWeight: '500' }]}>{label}</Txt>
      {count !== undefined ? <Txt style={[type.footnote as TextStyle, { color: fg, opacity: 0.6, fontVariant: ['tabular-nums'] }]}>{count}</Txt> : null}
    </Press>
  )
}

export function SearchBar({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) {
  const { c, dark } = useTheme()
  const [focus, setFocus] = useState(false)
  return (
    <View style={{ height: 52, borderRadius: radius.pill, backgroundColor: dark ? c.surface : c.surfaceMuted, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[5], gap: space[3], borderWidth: 1, borderColor: focus ? c.borderStrong : 'transparent' }}>
      <Icon name="search" size={17} color={c.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        returnKeyType="search"
        autoFocus={autoFocus}
        autoCorrect={false}
        style={[fontStyle(type.callout as TextStyle), { flex: 1, minWidth: 0, color: c.text, paddingVertical: 0, outlineWidth: 0 }]}
      />
      {value ? (
        <Pressable accessibilityLabel="Clear search" hitSlop={12} onPress={() => onChange('')}>
          <Icon name="close-circle" size={18} />
        </Pressable>
      ) : null}
    </View>
  )
}

export function Field({
  label,
  value,
  onChange,
  error,
  secure,
  ...rest
}: { label: string; value: string; onChange: (v: string) => void; error?: string | null; secure?: boolean } & Omit<ComponentProps<typeof TextInput>, 'value' | 'onChangeText' | 'onChange'>) {
  const { c } = useTheme()
  const [focus, setFocus] = useState(false)
  const [shown, setShown] = useState(false)
  return (
    <View style={{ gap: space[1] }}>
      <Text v="label" tone="secondary">
        {label}
      </Text>
      <View
        style={{
          height: 52,
          borderRadius: radius.control,
          backgroundColor: c.surface,
          borderWidth: focus || error ? 1.5 : 1,
          borderColor: error ? c.danger : focus ? c.text : c.border,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: space[3],
        }}
      >
        <TextInput
          {...rest}
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          secureTextEntry={secure && !shown}
          placeholderTextColor={c.textMuted}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          style={[fontStyle(type.body as TextStyle), { flex: 1, color: c.text, paddingVertical: 0, outlineWidth: 0 }]}
        />
        {secure ? (
          <Pressable accessibilityLabel={shown ? 'Hide password' : 'Show password'} hitSlop={12} onPress={() => setShown((s) => !s)}>
            <Icon name={shown ? 'eye-off-outline' : 'eye-outline'} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text v="footnote" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  )
}

export function Banner({ text, tone, icon, onPress }: { text: string; tone: 'success' | 'warning' | 'danger' | 'info'; icon?: IconName; onPress?: () => void }) {
  const { c } = useTheme()
  const dot = tone === 'success' ? c.success : tone === 'warning' ? c.warning : tone === 'danger' ? c.danger : c.borderStrong
  return (
    <Card flush>
      <Pressable disabled={!onPress} onPress={onPress} style={({ pressed }) => ({ padding: space[4], minHeight: 52, backgroundColor: pressed ? c.surfacePressed : 'transparent', flexDirection: 'row', alignItems: 'center', gap: space[3] })}>
        {icon ? <Ionicons name={icon} size={20} color={dot} /> : <StatusDot color={dot} />}
        <Text v="subhead" style={{ flex: 1 }}>
          {text}
        </Text>
        {onPress ? <Icon name="chevron-forward" size={16} color={c.borderStrong} /> : null}
      </Pressable>
    </Card>
  )
}

export type AttentionItem = { key: string; text: string; count?: number; tone: 'danger' | 'warning' | 'neutral'; onPress?: () => void }

export function Note({ title, text }: { title?: string; text: string }) {
  const { c } = useTheme()
  return (
    <View style={{ borderRadius: radius.card, padding: space[3], backgroundColor: c.surfaceMuted, flexDirection: 'row', gap: space[2] }}>
      <Ionicons name="information-circle-outline" size={18} color={c.textSecondary} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Txt style={[type.footnote as TextStyle, { color: c.text, fontWeight: '600' }]}>{title}</Txt> : null}
        <Txt style={[type.footnote as TextStyle, { color: c.textSecondary }]}>{text}</Txt>
      </View>
    </View>
  )
}

export function EmptyState({ icon, title, text, action, onAction }: { icon: IconName; title: string; text: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme()
  return (
    <View style={{ alignItems: 'center', alignSelf: 'center', maxWidth: 280, paddingVertical: space[10], gap: space[1] }}>
      <Icon name={icon} size={40} color={c.borderStrong} />
      <Text v="headline" style={{ textAlign: 'center', marginTop: space[3] }}>
        {title}
      </Text>
      <Text v="footnote" tone="muted" style={{ textAlign: 'center' }}>
        {text}
      </Text>
      {action ? <Button label={action} variant="secondary" size="md" onPress={onAction} style={{ marginTop: space[4] }} /> : null}
    </View>
  )
}

export function Avatar({ name, size = 36, presence }: { name: string; size?: 24 | 32 | 36 | 40 | 44 | 64; presence?: string }) {
  const { c } = useTheme()
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
  const t = size === 24 ? { ...type.caption, fontSize: 10 } : size <= 36 ? { ...type.footnote, fontWeight: '600' as const } : size === 64 ? { ...type.title, fontSize: 24 } : { ...type.subhead, fontWeight: '600' as const }
  const dot = size >= 64 ? 14 : 10
  return (
    <View accessibilityLabel={name} style={{ width: size, height: size }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
        <Txt style={[t as TextStyle, { color: c.textSecondary }]}>{initials}</Txt>
      </View>
      {presence ? <View style={{ position: 'absolute', right: -1, bottom: -1, width: dot, height: dot, borderRadius: radius.dot, backgroundColor: presence, borderWidth: 2, borderColor: c.surface }} /> : null}
    </View>
  )
}

export function Meter({ value, max, tone, height = 6 }: { value: number; max: number; tone?: string; height?: number }) {
  const { c } = useTheme()
  const pct = max > 0 ? Math.min(1, value / max) : 0
  return (
    <View style={{ height, borderRadius: radius.dot, backgroundColor: c.meter.track, overflow: 'hidden' }}>
      <View style={{ width: `${pct * 100}%`, height, borderRadius: radius.dot, backgroundColor: tone ?? c.meter.done }} />
    </View>
  )
}

export function Kpi({ label, value, detail, tone, onPress, wide, children }: { label: string; value: string; detail?: string; tone?: 'danger' | 'warning' | 'success'; onPress?: () => void; wide?: boolean; children?: ReactNode }) {
  const { c, shadow, dark } = useTheme()
  return (
    <Press
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      scaleTo={0.97}
      style={[{ flexBasis: wide ? '100%' : '46%', flexGrow: 1, minHeight: 96, padding: space[4], backgroundColor: c.surface, borderRadius: radius.card, borderWidth: dark ? 1 : 0, borderColor: c.border, gap: 2 }, shadow.card]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text v="footnote" tone="secondary" style={{ flex: 1, fontWeight: '500' }} numberOfLines={1}>
          {label}
        </Text>
        {onPress ? <Icon name="chevron-forward" size={15} color={c.borderStrong} /> : null}
      </View>
      <Text v={wide ? 'display' : 'figure'} tone={tone === 'danger' ? 'danger' : undefined} style={{ marginTop: 4 }}>
        {value}
      </Text>
      {children}
      {detail ? (
        <Text v="footnote" tone={tone === 'success' ? 'success' : tone === 'warning' ? 'warning' : 'muted'} numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
    </Press>
  )
}

export function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c } = useTheme()
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} scaleTo={0.9} style={{ width: 52, height: 52, borderRadius: radius.pill, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }} pressedStyle={{ backgroundColor: c.surfacePressed }}>
      <Icon name={icon} size={22} color={c.text} />
    </Press>
  )
}

export function PillHeader({ title, sub, status, icon, onBack, right, menu }: { title: string; sub?: string; status?: string; icon?: IconName; onBack?: () => void; right?: ReactNode; menu?: boolean }) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const drawer = useMenu()
  return (
    <View style={{ paddingTop: insets.top + space[2], paddingHorizontal: layout.gutter, paddingBottom: space[3], backgroundColor: c.background, flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
      {onBack ? <RoundButton icon="chevron-back" label="Back" onPress={onBack} /> : menu && drawer ? <RoundButton icon="reorder-two" label="Open menu" onPress={drawer.open} /> : null}
      {title ? (
        <View style={{ flexShrink: 1, minHeight: 52, borderRadius: radius.pill, backgroundColor: c.surface, paddingLeft: icon ? 6 : space[5], paddingRight: space[5], flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          {icon ? (
            <View style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={19} color={c.accent} />
            </View>
          ) : null}
          <View style={{ flexShrink: 1, paddingVertical: 6 }}>
            <Text v="headline" numberOfLines={1} accessibilityRole="header">
              {title}
            </Text>
            {status ? (
              <Text v="footnote" numberOfLines={1} style={{ color: c.accent, fontWeight: '500' }}>
                {status}
              </Text>
            ) : sub ? (
              <Text v="footnote" tone="muted" numberOfLines={1}>
                {sub}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
      <View style={{ flex: 1 }} />
      {right ? <View style={{ minHeight: 52, borderRadius: radius.pill, backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center', padding: 4, gap: 2 }}>{right}</View> : null}
    </View>
  )
}

export const glide = { animation: 'ios_from_right', animationDuration: 300, fullScreenGestureEnabled: true, freezeOnBlur: true } as const

export const pillStack = {
  ...glide,
  header: ({ options, back, navigation }: { options: { title?: string }; back?: unknown; navigation: { goBack: () => void } }) => <PillHeader title={options.title ?? ''} onBack={back ? () => navigation.goBack() : undefined} />,
}

export const TAB_CLEARANCE = 64 + space[8]

export function Screen({
  title,
  subtitle,
  status,
  icon,
  children,
  refreshing,
  onRefresh,
  right,
  scroll = true,
}: {
  title?: string
  subtitle?: string
  status?: string
  icon?: IconName
  children: ReactNode
  refreshing?: boolean
  onRefresh?: () => void
  right?: ReactNode
  scroll?: boolean
}) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const head = title ? <PillHeader title={title} sub={subtitle} status={status} icon={icon} right={right} menu /> : null
  if (!scroll)
    return (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        {head}
        <View style={{ flex: 1, paddingHorizontal: layout.gutter }}>{children}</View>
      </View>
    )
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {head}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: space[2], paddingHorizontal: layout.gutter, paddingBottom: insets.bottom + TAB_CLEARANCE + space[4] }}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={() => (feel('edge'), onRefresh())} tintColor={c.textMuted} /> : undefined}
      >
        {children}
      </ScrollView>
    </View>
  )
}

const LingerCtx = createContext<{ open: boolean; gone: () => void } | null>(null)

export function Linger({ children }: { children: ReactNode }) {
  const live = children !== null && children !== undefined && children !== false
  const [kept, setKept] = useState<ReactNode>(live ? children : null)
  if (live && kept !== children) setKept(children)
  const gone = useCallback(() => setKept(null), [])
  const shown = live ? children : kept
  return shown ? <LingerCtx.Provider value={{ open: live, gone }}>{shown}</LingerCtx.Provider> : null
}

export function Sheet({ open: asked, onClose, title, subtitle, children }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode }) {
  const linger = useContext(LingerCtx)
  const open = asked && (linger?.open ?? true)
  const [mounted, setMounted] = useState(open)
  const [kept, setKept] = useState({ title, subtitle, children })
  if (open && !mounted) setMounted(true)
  if (open && (kept.title !== title || kept.subtitle !== subtitle || kept.children !== children)) setKept({ title, subtitle, children })
  const lingering = linger && !linger.open ? linger.gone : null
  const gone = useCallback(() => {
    setMounted(false)
    lingering?.()
  }, [lingering])
  const shown = open ? { title, subtitle, children } : kept
  return mounted ? (
    <SheetBody open={open} onClose={onClose} onGone={gone} title={shown.title} subtitle={shown.subtitle}>
      {shown.children}
    </SheetBody>
  ) : null
}

function SheetBody({ open, onClose, onGone, title, subtitle, children }: { open: boolean; onClose: () => void; onGone: () => void; title: string; subtitle?: string; children: ReactNode }) {
  const { c, shadow } = useTheme()
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const still = useReducedMotion()
  const shown = useSharedValue(0)
  const drag = useSharedValue(0)
  const tall = useSharedValue(height)
  const measured = useSharedValue(false)
  const out = still ? 120 : 220
  const rise = useCallback(() => {
    drag.set(0)
    shown.set(still ? withTiming(1, { duration: 160 }) : withSpring(1, { damping: 26, stiffness: 240, mass: 0.9, overshootClamping: false }))
  }, [still, drag, shown])
  useEffect(() => {
    if (open) {
      if (measured.get()) rise()
    } else {
      shown.set(
        withTiming(0, { duration: out, easing: Easing.in(Easing.cubic) }, (done) => {
          if (done) scheduleOnRN(onGone)
        }),
      )
    }
  }, [open, out, shown, measured, rise, onGone])
  const leave = useCallback(() => {
    shown.set(
      withTiming(0, { duration: drag.get() > 0 ? 170 : out, easing: drag.get() > 0 ? Easing.out(Easing.quad) : Easing.in(Easing.cubic) }, (done) => {
        if (done) scheduleOnRN(onClose)
      }),
    )
  }, [shown, drag, out, onClose])
  const pull = usePanGesture({
    onUpdate: (e) => {
      'worklet'
      const y = e.translationY
      drag.set(y >= 0 ? y : -Math.min(24, Math.sqrt(-y) * 2.4))
    },
    onDeactivate: (e) => {
      'worklet'
      if (drag.get() > 90 || e.velocityY > 700) scheduleOnRN(leave)
      else drag.set(withSpring(0, { damping: 18, stiffness: 280, velocity: e.velocityY }))
    },
  })
  const backdrop = useAnimatedStyle(() => ({ opacity: Math.min(shown.value, 1) * (1 - Math.min(Math.max(drag.value, 0) / tall.value, 1) * 0.6) }))
  const panel = useAnimatedStyle(() => ({
    opacity: still ? shown.value : 1,
    transform: [{ translateY: (still ? 0 : (1 - shown.value) * (tall.value + 40)) + drag.value }],
  }))
  return (
    <Modal visible transparent animationType="none" onRequestClose={leave} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Reanimated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.overlay }, backdrop]}>
            <Pressable accessibilityLabel="Close" onPress={leave} style={{ flex: 1 }} />
          </Reanimated.View>
          <Reanimated.View
            onLayout={(e) => {
              tall.set(e.nativeEvent.layout.height)
              if (!measured.get()) {
                measured.set(true)
                if (open) rise()
              }
            }}
            style={[{ maxHeight: height - insets.top - space[6] + 48, marginBottom: -48, backgroundColor: c.surfaceRaised, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: layout.gutter, paddingBottom: insets.bottom + space[5] + 48, gap: space[5] }, Platform.OS === 'android' ? null : shadow.sheet, panel]}
          >
            <GestureDetector gesture={pull}>
              <View style={{ paddingTop: space[8], marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter }}>
                <View style={{ position: 'absolute', top: 10, alignSelf: 'center', width: 40, height: 5, borderRadius: radius.dot, backgroundColor: c.borderStrong, opacity: 0.45 }} />
                <Text v="title">{title}</Text>
                {subtitle ? (
                  <Text v="subhead" tone="muted">
                    {subtitle}
                  </Text>
                ) : null}
              </View>
            </GestureDetector>
            {children}
          </Reanimated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  )
}

export function Loading() {
  const { c } = useTheme()
  return (
    <View style={{ paddingVertical: space[10], alignItems: 'center' }}>
      <ActivityIndicator color={c.textMuted} />
    </View>
  )
}

export function Failed({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return <EmptyState icon="cloud-offline-outline" title="Couldn't load this" text={error instanceof Error ? error.message : 'Check your connection and try again.'} action={onRetry ? 'Try again' : undefined} onAction={onRetry} />
}

export function Tabs<T extends string>({ options, value, onChange }: { options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return <Segmented options={options} value={value} onChange={onChange} />
}

export function StatusDot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: radius.dot, backgroundColor: color }} />
}

export function Divider() {
  const { c } = useTheme()
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />
}

export function KeyValue({ label, value, last, tone }: { label: string; value: string; last?: boolean; tone?: 'danger' | 'warning' | 'success' | 'muted' }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, marginLeft: space[4], paddingRight: space[4], gap: space[3], borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
      <Text v="subhead" tone="secondary" style={{ flex: 1 }}>
        {label}
      </Text>
      <Text v="subhead" tone={tone} style={{ flexShrink: 1, textAlign: 'right', fontWeight: '500', fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
    </View>
  )
}

export function Bars({ data, max, target, height = 96 }: { data: { label: string; value: number; tone?: string; caption?: string }[]; max?: number; target?: number; height?: number }) {
  const { c } = useTheme()
  const top = Math.max(1, max ?? 0, target ?? 0, ...data.map((d) => d.value))
  return (
    <View style={{ gap: space[2] }}>
      <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: space[2] }}>
        {target ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: (target / top) * height, height: 1, backgroundColor: c.border }} /> : null}
        {data.map((d, i) => (
          <View key={`${d.label}-${i}`} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height }}>
            <View style={{ width: '62%', maxWidth: 22, height: Math.max(4, (d.value / top) * height), borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: d.value > 0 ? (d.tone ?? c.text) : c.surfaceMuted, opacity: d.value > 0 && !d.tone ? 0.85 : 1 }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        {data.map((d, i) => (
          <Text key={`${d.label}-l-${i}`} v="caption" tone="muted" style={{ flex: 1, textAlign: 'center', fontWeight: '400' }} numberOfLines={1}>
            {d.label}
          </Text>
        ))}
      </View>
    </View>
  )
}

export function Stat({ label, value, tone, detail }: { label: string; value: string; tone?: 'danger' | 'warning' | 'success'; detail?: string }) {
  return (
    <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
      <Text v="footnote" tone="secondary" numberOfLines={1}>
        {label}
      </Text>
      <Text v="figureSmall" tone={tone === 'danger' ? 'danger' : undefined} numberOfLines={1}>
        {value}
      </Text>
      {detail ? (
        <Text v="caption" tone="muted" numberOfLines={1} style={{ fontWeight: '400' }}>
          {detail}
        </Text>
      ) : null}
    </View>
  )
}

export function Attention({ title = 'Needs attention', items }: { title?: string; items: AttentionItem[] }) {
  const { c } = useTheme()
  if (!items.length) return null
  return (
    <Card flush>
      <View style={{ paddingHorizontal: space[4], paddingTop: space[4], paddingBottom: space[1] }}>
        <Text v="label">{title}</Text>
      </View>
      {items.map((it, i) => (
        <Pressable
          key={it.key}
          disabled={!it.onPress}
          onPress={it.onPress}
          accessibilityRole={it.onPress ? 'button' : undefined}
          style={({ pressed }) => ({ backgroundColor: pressed ? c.surfacePressed : 'transparent', paddingLeft: space[4], flexDirection: 'row', alignItems: 'center', gap: space[3] })}
        >
          <StatusDot color={it.tone === 'danger' ? c.danger : it.tone === 'warning' ? c.warning : c.borderStrong} />
          <View style={{ flex: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: space[2], paddingRight: space[4], borderBottomWidth: i === items.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
            <Text v="subhead" style={{ flex: 1 }} numberOfLines={1}>
              {it.text}
            </Text>
            {it.count !== undefined ? (
              <Text v="headline" style={{ fontVariant: ['tabular-nums'] }}>
                {it.count}
              </Text>
            ) : null}
            {it.onPress ? <Icon name="chevron-forward" size={15} color={c.borderStrong} /> : null}
          </View>
        </Pressable>
      ))}
    </Card>
  )
}

export function Segments({ parts, height = 8 }: { parts: { value: number; color: string }[]; height?: number }) {
  const { c } = useTheme()
  const total = parts.reduce((n, p) => n + p.value, 0)
  return (
    <View style={{ height, flexDirection: 'row', gap: 2, borderRadius: radius.dot, overflow: 'hidden', backgroundColor: total ? 'transparent' : c.meter.track }}>
      {parts
        .filter((p) => p.value > 0)
        .map((p, i) => (
          <View key={i} style={{ flex: p.value, backgroundColor: p.color }} />
        ))}
    </View>
  )
}

export function Legend({ items }: { items: { label: string; value: string | number; color: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space[2] }}>
      {items.map((it) => (
        <View key={it.label} style={{ width: '50%', flexDirection: 'row', alignItems: 'center', gap: space[2], paddingRight: space[3] }}>
          <StatusDot color={it.color} />
          <Text v="footnote" tone="secondary" style={{ flex: 1 }} numberOfLines={1}>
            {it.label}
          </Text>
          <Text v="footnote" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
            {it.value}
          </Text>
        </View>
      ))}
    </View>
  )
}

export function Hero({ label, value, unit, detail, onPress, right, children }: { label: string; value: string; unit?: string; detail?: string; onPress?: () => void; right?: ReactNode; children?: ReactNode }) {
  const { c } = useTheme()
  return (
    <Press disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} scaleTo={0.98}>
      <Card hero style={{ gap: space[4] }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
              {label}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
              <Text v="display">{value}</Text>
              {unit ? (
                <Text v="subhead" tone="secondary">
                  {unit}
                </Text>
              ) : null}
            </View>
            {detail ? (
              <Text v="footnote" tone="muted">
                {detail}
              </Text>
            ) : null}
          </View>
          {right}
          {onPress && !right ? <Icon name="chevron-forward" size={17} color={c.borderStrong} /> : null}
        </View>
        {children}
      </Card>
    </Press>
  )
}
