import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { type ComponentProps, type ReactNode, useState } from 'react'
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
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { layout, opacity, radius, space, type, useTheme, type StageTone } from '@/theme'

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
  return <RNText {...rest} style={[type[v] as TextStyle, { color }, style]} />
}

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { c } = useTheme()
  return <Ionicons name={name} size={size} color={color ?? c.textMuted} />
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
  const fill: Record<ButtonVariant, [string, string, string?]> = {
    primary: [c.primary, c.textOnPrimary],
    secondary: [c.primarySoft, c.primarySoftText],
    outline: [c.surface, c.text, c.border],
    ghost: ['transparent', c.primary],
    danger: [c.danger, c.textOnDanger],
    dangerQuiet: [c.dangerSoft, c.dangerText],
  }
  const [bg, fg, border] = fill[variant]
  const height = size === 'lg' ? 48 : size === 'md' ? 44 : 34
  const off = disabled || busy
  return (
    <View style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !!off, busy: !!busy }}
        disabled={off}
        hitSlop={size === 'sm' ? 4 : 0}
        onPress={() => {
          if (variant === 'primary') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
          onPress?.()
        }}
        style={({ pressed }) => ({
          height,
          borderRadius: radius.control,
          backgroundColor: bg,
          borderWidth: border ? 1 : 0,
          borderColor: border,
          paddingHorizontal: size === 'sm' ? space[3] : space[5],
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space[2],
          opacity: disabled ? opacity.disabled : pressed ? opacity.pressed : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        })}
      >
        {busy ? (
          <ActivityIndicator color={fg} />
        ) : (
          <>
            {icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
            <RNText style={[(size === 'sm' ? { ...type.subhead, fontWeight: '600' } : type.button) as TextStyle, { color: fg }]}>{label}</RNText>
          </>
        )}
      </Pressable>
      {disabled && reason ? (
        <Text v="footnote" tone="muted" style={{ marginTop: space[1] }}>
          {reason}
        </Text>
      ) : null}
    </View>
  )
}

export function Card({ children, style, tinted, flush }: { children: ReactNode; style?: StyleProp<ViewStyle>; tinted?: boolean; flush?: boolean }) {
  const { c } = useTheme()
  return (
    <View
      style={[
        {
          backgroundColor: tinted ? c.band : c.surface,
          borderRadius: radius.card,
          borderWidth: 1,
          borderColor: tinted ? 'transparent' : c.border,
          padding: flush ? 0 : layout.cardPad,
          overflow: flush ? 'hidden' : 'visible',
        },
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
}: {
  title: string
  subtitle?: string | null
  leading?: ReactNode
  trailing?: ReactNode
  chevron?: boolean
  onPress?: () => void
  last?: boolean
  compact?: boolean
}) {
  const { c } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: compact ? layout.rowHeightCompact : layout.rowHeight, paddingHorizontal: space[4], gap: space[3] }}>
        {leading}
        <View style={{ flex: 1, paddingVertical: space[3], borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border, flexDirection: 'row', alignItems: 'center', gap: space[3], alignSelf: 'stretch' }}>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text v={compact ? 'callout' : 'body'} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text v="footnote" tone="muted" numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {trailing}
          {chevron ? <Icon name="chevron-forward" size={16} /> : null}
        </View>
      </View>
    </Pressable>
  )
}

export function IconTile({ name, tone }: { name: IconName; tone?: string }) {
  const { c } = useTheme()
  return (
    <View style={{ width: 32, height: 32, borderRadius: radius.control, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={18} color={tone ?? c.textSecondary} />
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
          : tone === 'info'
            ? [c.infoSoft, c.infoText, c.info]
            : tone === 'neutral'
              ? [c.neutralSoft, c.neutralText, c.borderStrong]
              : [c.stage[tone].soft, c.stage[tone].text, c.stage[tone].solid]
  return (
    <View style={{ height: 22, borderRadius: radius.chip, paddingHorizontal: space[2], backgroundColor: bg, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}>
      {dot ? <View style={{ width: 6, height: 6, borderRadius: radius.dot, backgroundColor: solid }} /> : null}
      <RNText maxFontSizeMultiplier={1.3} style={[type.caption as TextStyle, { color: fg, fontWeight: '600' }]}>
        {label}
      </RNText>
    </View>
  )
}

export function SectionHeader({ label, count, action, onAction }: { label: string; count?: number; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 36, marginTop: space[6], marginBottom: space[1], paddingHorizontal: space[1] }}>
      <Text v="footnote" tone="muted" style={{ fontWeight: '600', flex: 1, textTransform: 'uppercase', letterSpacing: 0.6 }}>
        {label}
        {count !== undefined ? `  ${count}` : null}
      </Text>
      {action ? <Button label={action} variant="ghost" size="sm" onPress={onAction} /> : null}
    </View>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  const { c, shadow } = useTheme()
  return (
    <View accessibilityRole="tablist" style={{ height: 40, backgroundColor: c.surfaceMuted, borderRadius: radius.control, padding: 3, flexDirection: 'row' }}>
      {options.map(([k, label]) => {
        const on = k === value
        return (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              void Haptics.selectionAsync()
              onChange(k)
            }}
            style={[{ flex: 1, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.surface : 'transparent' }, on ? shadow.card : null]}
          >
            <Text v="subhead" tone={on ? undefined : 'muted'} style={{ fontWeight: '600' }} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function FilterChip({ label, on, count, onPress, tone, icon }: { label: string; on: boolean; count?: number; onPress: () => void; tone?: StageTone; icon?: IconName }) {
  const { c } = useTheme()
  const bg = on ? (tone ? c.stage[tone].soft : c.primarySoft) : c.surface
  const fg = on ? (tone ? c.stage[tone].text : c.primarySoftText) : c.textSecondary
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{ height: 34, borderRadius: radius.chip, paddingHorizontal: space[3], backgroundColor: bg, borderWidth: 1, borderColor: on ? 'transparent' : c.border, flexDirection: 'row', alignItems: 'center', gap: 6 }}
    >
      {icon ? <Ionicons name={icon} size={16} color={fg} /> : null}
      <RNText style={[type.subhead as TextStyle, { color: fg, fontWeight: on ? '600' : '400' }]}>{label}</RNText>
      {count !== undefined ? <RNText style={[type.subhead as TextStyle, { color: fg, opacity: 0.75, fontVariant: ['tabular-nums'] }]}>{count}</RNText> : null}
    </Pressable>
  )
}

export function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const { c } = useTheme()
  const [focus, setFocus] = useState(false)
  return (
    <View style={{ height: 44, borderRadius: radius.control, backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[3], gap: space[2], borderWidth: 1, borderColor: focus ? c.ring : c.border }}>
      <Icon name="search" size={18} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        returnKeyType="search"
        autoCorrect={false}
        style={[type.callout as TextStyle, { flex: 1, color: c.text, paddingVertical: 0, outlineWidth: 0 }]}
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
      <Text v="subhead" style={{ fontWeight: '600' }}>
        {label}
      </Text>
      <View
        style={{
          height: 48,
          borderRadius: radius.control,
          backgroundColor: c.surface,
          borderWidth: focus || error ? 2 : 1,
          borderColor: error ? c.danger : focus ? c.ring : c.border,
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
          style={[type.body as TextStyle, { flex: 1, color: c.text, paddingVertical: 0, outlineWidth: 0 }]}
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
  const [bg, fg] = tone === 'success' ? [c.successSoft, c.successText] : tone === 'warning' ? [c.warningSoft, c.warningText] : tone === 'danger' ? [c.dangerSoft, c.dangerText] : [c.infoSoft, c.infoText]
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={{ borderRadius: radius.control, padding: space[3], minHeight: 48, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
      <Ionicons name={icon ?? 'information-circle-outline'} size={20} color={fg} />
      <RNText style={[type.subhead as TextStyle, { color: fg, flex: 1 }]}>{text}</RNText>
      {onPress ? <Ionicons name="chevron-forward" size={16} color={fg} /> : null}
    </Pressable>
  )
}

export function Note({ title, text }: { title?: string; text: string }) {
  const { c } = useTheme()
  return (
    <View style={{ borderRadius: radius.control, padding: space[3], backgroundColor: c.noteSurface, borderWidth: 1, borderColor: c.noteBorder, gap: 2 }}>
      {title ? <RNText style={[type.subhead as TextStyle, { color: c.noteText, fontWeight: '600' }]}>{title}</RNText> : null}
      <RNText style={[type.subhead as TextStyle, { color: c.noteText }]}>{text}</RNText>
    </View>
  )
}

export function EmptyState({ icon, title, text, action, onAction }: { icon: IconName; title: string; text: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme()
  return (
    <View style={{ alignItems: 'center', alignSelf: 'center', maxWidth: 280, paddingVertical: space[10], gap: space[1] }}>
      <View style={{ width: 64, height: 64, borderRadius: radius.card, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center', marginBottom: space[3] }}>
        <Icon name={icon} size={30} />
      </View>
      <Text v="headline" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      <Text v="subhead" tone="muted" style={{ textAlign: 'center' }}>
        {text}
      </Text>
      {action ? <Button label={action} variant="secondary" size="md" onPress={onAction} style={{ marginTop: space[5] }} /> : null}
    </View>
  )
}

const HUES: StageTone[] = ['search', 'searchQc', 'typing', 'typingQc', 'rts', 'sent']

export function Avatar({ name, size = 36 }: { name: string; size?: 24 | 32 | 36 | 44 | 64 }) {
  const { c } = useTheme()
  const hue = HUES[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % HUES.length] ?? 'search'
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
  const t = size === 24 ? type.caption : size === 32 ? { ...type.footnote, fontWeight: '600' as const } : size === 64 ? type.title : { ...type.subhead, fontWeight: '600' as const }
  return (
    <View accessibilityLabel={name} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.stage[hue].soft, alignItems: 'center', justifyContent: 'center' }}>
      <RNText style={[t as TextStyle, { color: c.stage[hue].text }]}>{initials}</RNText>
    </View>
  )
}

export function Meter({ value, max, tone }: { value: number; max: number; tone?: string }) {
  const { c } = useTheme()
  const pct = max > 0 ? Math.min(1, value / max) : 0
  return (
    <View style={{ height: 6, borderRadius: radius.dot, backgroundColor: c.meter.track, overflow: 'hidden' }}>
      <View style={{ width: `${pct * 100}%`, height: 6, borderRadius: radius.dot, backgroundColor: tone ?? (pct >= 1 ? c.success : c.meter.done) }} />
    </View>
  )
}

export function Kpi({ label, value, detail, tone, onPress, wide, children }: { label: string; value: string; detail?: string; tone?: 'danger' | 'warning' | 'success'; onPress?: () => void; wide?: boolean; children?: ReactNode }) {
  const { c } = useTheme()
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexBasis: wide ? '100%' : '47%', flexGrow: 1, minHeight: 92, padding: space[4], backgroundColor: pressed ? c.surfacePressed : c.surface, borderRadius: radius.card, borderWidth: 1, borderColor: c.border, gap: space[1] })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text v="footnote" tone="muted" style={{ flex: 1 }}>
          {label}
        </Text>
        {onPress ? <Icon name="chevron-forward" size={16} /> : null}
      </View>
      <Text v={wide ? 'figure' : 'figureSmall'} tone={tone} style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
      {children}
      {detail ? (
        <Text v="footnote" tone={tone ?? 'muted'}>
          {detail}
        </Text>
      ) : null}
    </Pressable>
  )
}

export function Screen({
  title,
  subtitle,
  children,
  refreshing,
  onRefresh,
  right,
  scroll = true,
}: {
  title?: string
  subtitle?: string
  children: ReactNode
  refreshing?: boolean
  onRefresh?: () => void
  right?: ReactNode
  scroll?: boolean
}) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const head = title ? (
    <View style={{ paddingTop: space[2], paddingBottom: space[3], flexDirection: 'row', alignItems: 'flex-end' }}>
      <View style={{ flex: 1 }}>
        <Text v="largeTitle" accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text v="subhead" tone="muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  ) : null
  if (!scroll)
    return (
      <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top, paddingHorizontal: layout.gutter }}>
        {head}
        {children}
      </View>
    )
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingTop: insets.top + space[2], paddingHorizontal: layout.gutter, paddingBottom: space[16] }}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.textMuted} /> : undefined}
    >
      {head}
      {children}
    </ScrollView>
  )
}

export function Sheet({ open, onClose, title, subtitle, children }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode }) {
  const { c, shadow } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.overlay }} />
        <View style={[{ backgroundColor: c.surfaceRaised, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: space[4], paddingTop: space[5], paddingBottom: insets.bottom + space[4], gap: space[4] }, shadow.sheet]}>
          <View style={{ position: 'absolute', top: 8, alignSelf: 'center', width: 36, height: 4, borderRadius: radius.dot, backgroundColor: c.borderStrong, opacity: 0.4 }} />
          <View>
            <Text v="title">{title}</Text>
            {subtitle ? (
              <Text v="subhead" tone="muted">
                {subtitle}
              </Text>
            ) : null}
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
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
  const { c } = useTheme()
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: c.border }} contentContainerStyle={{ gap: space[5] }}>
      {options.map(([k, label]) => {
        const on = k === value
        return (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              void Haptics.selectionAsync()
              onChange(k)
            }}
            style={{ height: 44, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: on ? c.primary : 'transparent', marginBottom: -1 }}
          >
            <Text v="subhead" tone={on ? undefined : 'muted'} style={{ fontWeight: on ? '600' : '500' }}>
              {label}
            </Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

export function StatusDot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: radius.dot, backgroundColor: color }} />
}

export function Divider() {
  const { c } = useTheme()
  return <View style={{ height: 1, backgroundColor: c.border }} />
}

export function KeyValue({ label, value, last, tone }: { label: string; value: string; last?: boolean; tone?: 'danger' | 'warning' | 'success' | 'muted' }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: space[4], gap: space[3], borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <Text v="subhead" tone="muted" style={{ flex: 1 }}>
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
        {target ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: (target / top) * height, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: c.borderStrong }} /> : null}
        {data.map((d, i) => (
          <View key={`${d.label}-${i}`} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height }}>
            {d.caption ? (
              <Text v="caption" tone="muted" style={{ marginBottom: 2, fontVariant: ['tabular-nums'] }}>
                {d.caption}
              </Text>
            ) : null}
            <View style={{ width: '70%', maxWidth: 28, height: Math.max(d.value > 0 ? 4 : 2, (d.value / top) * (height - 18)), backgroundColor: d.value > 0 ? (d.tone ?? c.primary) : c.surfaceMuted }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        {data.map((d, i) => (
          <Text key={`${d.label}-l-${i}`} v="caption" tone="muted" style={{ flex: 1, textAlign: 'center' }} numberOfLines={1}>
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
      <Text v="caption" tone="muted" numberOfLines={1}>
        {label}
      </Text>
      <Text v="headline" tone={tone} style={{ fontVariant: ['tabular-nums'] }} numberOfLines={1}>
        {value}
      </Text>
      {detail ? (
        <Text v="caption" tone="muted" numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
    </View>
  )
}
